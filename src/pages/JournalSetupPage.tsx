import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { JournalCoverPreview } from '../features/journal-setup/components/JournalCoverPreview';
import { mockJournal } from '../features/journal-setup/data/mockJournal';

export function JournalSetupPage() {
  return (
    <main className="setup-page">
      <section className="setup-copy">
        <span className="eyebrow">Journal setup preview</span>
        <h1>Make the year feel like yours.</h1>
        <p>This first version demonstrates the planned setup experience using temporary data. The form and saving behavior will be added later.</p>
        <div className="setup-actions">
          <Button type="button">Choose this look</Button>
          <Link className="text-link" to="/">Back to journal</Link>
        </div>
      </section>
      <JournalCoverPreview journal={mockJournal} />
    </main>
  );
}
