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

function Emblem() {
  return <span className="haechi-emblem" aria-hidden="true"><img src={artwork} alt=""/></span>;
}

export function HaechiWordmark() {
  return <div className="haechi-wordmark">
    <Emblem/>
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
    <div className="haechi-hero-banner">
      <div className="guardian-window" aria-hidden="true">
        <img src={artwork} className="haechi-hero-art" alt="" width={1672} height={941} fetchPriority="high"/>
      </div>
      <div className="haechi-hero-copy">
        <div className="hero-identity"><Emblem/><h1>{title==="HAE TrustFlow"?<>HAE <span>TrustFlow</span></>:title}</h1></div>
        <p className="haechi-hero-headline">{headline}</p>
        <p className="haechi-hero-description">{description}</p>
        {action&&<a className="haechi-hero-action" href={action.href}>{action.text}<span aria-hidden="true">→</span></a>}
      </div>
    </div>
    <div className="haechi-hero-bar">
      <span className="haechi-module-label">{label}</span>
      {environment&&<span className="environment-tag">{environment}</span>}
    </div>
  </header>;
}
