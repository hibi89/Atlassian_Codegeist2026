import React from "react";

const artwork = "./white-tiger-ink.jpg";

export const modules = [
  { name: "HAE", short: "Intent", description: "Choose a supported change, incident or release review." },
  { name: "LA", short: "Plan", description: "Inspect the typed operations before requesting an action." },
  { name: "TruthGate 2.0", short: "Evidence", description: "Compare observed source revisions and reported claims." },
  { name: "SovereignGuard 2.0", short: "Policy", description: "Review the policy decision and any exact approval required." },
  { name: "ProofGraph", short: "Lineage", description: "Follow evidence, decisions and observed receipts." },
];

export function WhiteTigerWordmark() {
  return <div className="tiger-wordmark">
    <img src={artwork} alt="" className="tiger-emblem" width={38} height={38}/>
    <div><strong>WhiteTiger AI</strong><small>Evidence governance</small></div>
  </div>;
}

export function WhiteTigerHero({label,title,headline,description,environment,action}: {
  label: string;
  title: string;
  headline: string;
  description: string;
  environment?: string;
  action?: { href: string; text: string };
}) {
  return <header className="hero tiger-hero">
    <div className="tiger-hero-bar"><WhiteTigerWordmark/><span className="tiger-module-label">{label}</span>{environment&&<span className="environment-tag">{environment}</span>}</div>
    <div className="tiger-hero-banner">
      <img src={artwork} className="tiger-hero-art" alt="" width={2098} height={749} fetchPriority="high"/>
      <div className="tiger-hero-copy">
        <h1>{title}</h1>
        <p className="tiger-hero-headline">{headline}</p>
        <p className="tiger-hero-description">{description}</p>
        {action&&<a className="tiger-hero-action" href={action.href}>{action.text}<span aria-hidden="true">→</span></a>}
      </div>
    </div>
  </header>;
}
