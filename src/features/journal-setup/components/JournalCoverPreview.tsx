import type { CSSProperties } from 'react';
import type { JournalSetup } from '../types/journal';

type JournalCoverPreviewProps = {
  journal: JournalSetup;
};

export function JournalCoverPreview({ journal }: JournalCoverPreviewProps) {
  return (
    <article
      className="journal-cover"
      style={{ '--journal-accent': journal.primaryColor } as CSSProperties}
    >
      <span className="journal-cover__eyebrow">Personal journal</span>
      <h2>{journal.journalName}</h2>
      <p className="journal-cover__year">{journal.year}</p>
      <div className="journal-cover__rule" />
      <p>Word of the year</p>
      <strong>{journal.wordOfTheYear}</strong>
    </article>
  );
}
