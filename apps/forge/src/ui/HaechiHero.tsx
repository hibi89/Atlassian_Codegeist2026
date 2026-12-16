import React from "react";

const artwork = "./haechi-guardian.jpg";

export const modules = [
  { name: "HAE", short: "Intent", description: "Choose a supported change, incident or release review." },
  { name: "LA", short: "Plan", description: "Inspect the typed operations before requesting an action." },
  { name: "TruthGate 2.0", short: "Evidence", description: "Compare observed source revisions and reported claims." },
  { name: "SovereignGuard 2.0", short: "Policy", description: "Review the policy decision and any exact approval required." },
  { name: "ProofGraph", short: "Lineage", description: "Follow evidence, decisions and observed receipts." },
];

const marks = [
  "M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5",
  "M19 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM17 16l5 5M11 14v.1M9 8a2 2 0 1 1 3 2l-1 1v.5",
  "M12 2l9 4v6q0 6-9 10-9-4-9-10V6zM8 12l3 3 5-6",
  "M5 16l6-9 7 9M8 18h8M15 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  "M5 3h14v18H5zM9 8h6M9 12h6M9 16h3",
];

export function Mark({index}:{index:number}) {
  return <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" className="module-mark" aria-hidden="true"><path d={marks[index]}/></svg>;
}

export function HaechiWordmark() {
  return <div className="haechi-wordmark">
    <svg className="haechi-emblem" width="38" height="42" viewBox="0 0 40 44" aria-hidden="true">
      <path d="M20 2Q28 7 38 8V23Q38 33 20 42Q2 33 2 23V8Q12 7 20 2Z" fill="#071933" stroke="#c2d8ff" strokeWidth="2"/>
      <path fill="#edf5ff" d="M5 10L15 14L20 9L25 14L35 10L30 17L22 20L20 24L18 20L10 17ZM6 18L15 23L20 29L25 23L34 18L31 28L24 31L20 37L16 31L9 28Z"/>
      <path fill="#40bbff" d="M10 19L16 21L18 25L12 23ZM30 19L24 21L22 25L28 23Z"/>
    </svg>
    <div><strong>HAE TrustFlow</strong><small>Evidence governance</small></div>
  </div>;
}

export function HaechiHero({label,title,headline,description,environment,action}: {
  label: string;
  title: string;
  headline: string;
  description: string;
  environment?: string;
  action?: { href: string; text: string };
}) {
  return <header className="hero haechi-hero">
    <div className="haechi-hero-bar"><HaechiWordmark/><span className="haechi-module-label">{label}</span>{environment&&<span className="environment-tag">{environment}</span>}</div>
    <div className="haechi-hero-banner">
      <img src={artwork} className="haechi-hero-art" alt="" width={2172} height={724} fetchPriority="high"/>
      <div className="haechi-hero-copy">
        <h1>{title}</h1>
        <p className="haechi-hero-headline">{headline}</p>
        <p className="haechi-hero-description">{description}</p>
        {action&&<a className="haechi-hero-action" href={action.href}>{action.text}<span aria-hidden="true">→</span></a>}
      </div>
    </div>
  </header>;
}
