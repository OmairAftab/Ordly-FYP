import { FlaskConical } from 'lucide-react';
import { PageTitle, Panel } from '../ui';

export function RecoveryPage() {
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="Future capability"
        title="Recovery lab"
        description="Compare possible recovery actions when delivery is at risk."
      />
      <Panel title="Not implemented yet">
        <div className="v2-inline">
          <FlaskConical size={20} aria-hidden="true" />
          <p>Recovery analysis is planned for a future version.</p>
        </div>
      </Panel>
    </div>
  );
}
