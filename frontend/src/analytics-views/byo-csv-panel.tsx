import { useState, type ChangeEvent } from "react";
import type { PortfolioSandboxPayload } from "../api-schema";
import {
  BYO_CSV_MAX_COMPANIES,
  BYO_CSV_REQUIRED_HEADERS,
  BYO_CSV_TEMPLATE,
  buildByoSandboxPayload,
  parseByoPortfolioCsv,
} from "./byo-csv";

export function ByoCsvPanel({
  basePayload,
  onLoadPortfolio,
  onClose,
}: {
  basePayload: PortfolioSandboxPayload;
  onLoadPortfolio: (filename: string, payload: PortfolioSandboxPayload, warnings: string[]) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  const applyCsv = (filename: string, rawCsv: string) => {
    const parsed = parseByoPortfolioCsv(rawCsv);
    if (parsed.errors.length > 0) {
      setErrors(parsed.errors);
      setWarnings(parsed.warnings);
      return;
    }
    const nextPayload = buildByoSandboxPayload(basePayload, parsed.companies);
    setErrors([]);
    setWarnings(parsed.warnings);
    onLoadPortfolio(filename, nextPayload, parsed.warnings);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const rawCsv = await file.text();
    setText(rawCsv);
    applyCsv(file.name, rawCsv);
    event.target.value = "";
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([`${BYO_CSV_TEMPLATE}\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vee-portfolio-template.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="vee-byo-panel" aria-label="Bring your own portfolio CSV">
      <div className="vee-byo-head">
        <div>
          <h2>Bring your own portfolio (browser-only CSV)</h2>
          <p className="vee-byo-note">
            Runs 100% in your browser. Your CSV is parsed locally and never uploaded or stored.
            Companies are scored against the 32 simulated comps and assumed priors — not a
            real-company forecast.
          </p>
        </div>
        <button type="button" className="vee-byo-btn" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="vee-byo-controls">
        <label className="vee-byo-file-label">
          <span>Choose CSV file (max {BYO_CSV_MAX_COMPANIES} rows)</span>
          <input
            type="file"
            accept=".csv,text/csv"
            aria-label="Choose portfolio CSV file"
            onChange={(event) => void handleFileChange(event)}
          />
        </label>
        <div className="vee-byo-btn-row">
          <button type="button" className="vee-byo-btn" onClick={handleDownloadTemplate}>
            Download CSV template
          </button>
          <button
            type="button"
            className="vee-byo-btn vee-byo-btn-primary"
            onClick={() => applyCsv("pasted-portfolio.csv", text)}
          >
            Load CSV in browser
          </button>
        </div>
      </div>

      <label className="vee-byo-textarea-label">
        <span>Or paste CSV rows</span>
        <textarea
          aria-label="Paste portfolio CSV"
          rows={5}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={`${BYO_CSV_REQUIRED_HEADERS.join(",")}\nExample Co,healthtech,16,0.9,4.5,18,0.75,1.5,1.6,120%,112%`}
        />
      </label>

      <p className="vee-byo-schema">
        Required columns: <code>{BYO_CSV_REQUIRED_HEADERS.join(", ")}</code>
      </p>

      {errors.length > 0 && (
        <div className="vee-byo-alert vee-byo-alert-error" role="alert">
          <strong>Could not import CSV:</strong>
          <ul>
            {errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {warnings.length > 0 && errors.length === 0 && (
        <div className="vee-byo-alert vee-byo-alert-warn" role="status">
          <strong>Imported with notes:</strong>
          <ul>
            {warnings.map((warn) => (
              <li key={warn}>{warn}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
