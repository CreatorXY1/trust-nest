import React from 'react';

interface CaseDocketGuidelinesViewProps {
  onBack: () => void;
}

const GUIDELINES = [
  {
    name: 'Order Exception',
    identifier: 'Complete order reference, beginning with ORD-…',
    use: 'Review an order that has a dispute, a terminal exception state, or matching exception evidence in its tracking history.',
  },
  {
    name: 'Handover Failure',
    identifier: 'Complete order reference, beginning with ORD-…',
    use: 'Review an order with an expired unused handover token, matching handover-failure tracking evidence, or an OUT_FOR_DELIVERY status lasting more than 48 hours. A dispute by itself does not make an order a handover failure.',
  },
  {
    name: 'Dispute Investigation',
    identifier: 'Dispute record UUID',
    use: 'Review a specific dispute record. Use its dispute UUID, not the related order reference.',
  },
  {
    name: 'Merchant Catalog Investigation',
    identifier: 'Registered business name; select the matching business from search. The business UUID is used in the background.',
    use: 'Review a business with qualifying business or seller verification evidence, an open risk flag, an administrative action, or inactive catalog evidence. An ordinary active listing alone does not qualify.',
  },
];

export const CaseDocketGuidelinesView: React.FC<CaseDocketGuidelinesViewProps> = ({ onBack }) => (
  <div className="view-container collaboration-view admin-workspace">
    <div className="view-header">
      <div>
        <p className="workspace-eyebrow">CROSS-TEAM COLLABORATION</p>
        <h1 className="view-title">Case Dockets &amp; RFIs Guidelines</h1>
        <p className="view-subtitle">Choose the case type that matches the record you need to review, then provide that type’s identifier.</p>
      </div>
      <button className="btn btn-secondary" type="button" onClick={onBack}>Back to Case Dockets &amp; RFIs</button>
    </div>

    <section className="collaboration-card" aria-labelledby="case-type-guide-title">
      <h2 id="case-type-guide-title" className="section-title">Case types and identifiers</h2>
      <div className="collaboration-guidelines-list">
        {GUIDELINES.map((item) => (
          <article className="collaboration-guideline" key={item.name}>
            <h3>{item.name}</h3>
            <p><strong>Enter:</strong> {item.identifier}</p>
            <p>{item.use}</p>
          </article>
        ))}
      </div>
    </section>

    <section className="collaboration-card" aria-labelledby="how-to-use-title">
      <h2 id="how-to-use-title" className="section-title">How to use the page</h2>
      <ol className="collaboration-guidelines-steps">
        <li>Select a case type and enter its identifier. A complete identifier loads automatically; you do not need to press Refresh to open it.</li>
        <li>For Merchant Catalog Investigation, use <strong>Find business</strong> to search by the registered business display name, then select the matching business. The business identifier is handled in the background; the seller account UUID is not shown or required.</li>
        <li>Use the Team RFI inbox to open an active request’s linked case. Your team must have the required case access to view its docket.</li>
        <li>Use <strong>Refresh</strong> to refresh the inbox and any case already loaded on the page. Refresh does not open a case that has not loaded yet.</li>
        <li>Case dockets are read-only. Use Request Information to send a question to another team when you have permission and access to the case.</li>
      </ol>
      <p className="text-muted">If a case does not load, check that the identifier belongs to the selected case type and that your team has access. A business search with no results can mean no eligible business matched; it does not prove that the business record does not exist.</p>
    </section>
  </div>
);
