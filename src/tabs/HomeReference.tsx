import { useState } from 'react';
import { FILM_LESSONS, LESSON_CATEGORIES, filterFilmLessons, type LessonCategory } from '../reference/filmLessons';

export function HomeReference() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<LessonCategory | 'All'>('All');
  const results = filterFilmLessons(query, category);
  return <section className="home-reference">
    <div className="ui2-eyebrow">LEARN THE CRAFT</div>
    <h1>Reference</h1>
    <p className="tagline">Explore filmmaking lessons from StudioBinder, without opening a project.</p>
    <div className="reference-controls">
      <input type="search" aria-label="Search filmmaking lessons" placeholder="Search lessons…" value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="Filter lesson category" value={category} onChange={e => setCategory(e.target.value as LessonCategory | 'All')}>
        <option value="All">All categories</option>{LESSON_CATEGORIES.map(c => <option key={c}>{c}</option>)}
      </select>
      <span className="muted small" aria-live="polite">{results.length} of {FILM_LESSONS.length} resources</span>
    </div>
    {results.length === 0 && <p className="muted">No matching lessons.</p>}
    {LESSON_CATEGORIES.map(c => {
      const lessons = results.filter(l => l.category === c);
      return lessons.length ? <section key={c} className="reference-group"><h2>{c}</h2><div className="reference-lesson-grid">{lessons.map(l => <a key={l.url} className="reference-lesson" href={l.url} target="_blank" rel="noopener noreferrer"><span className="reference-play" aria-hidden="true">{l.kind === 'Video' ? '▶' : '↗'}</span><span><strong>{l.title}</strong><span className="muted small">StudioBinder · {l.kind}</span></span><span aria-hidden="true" className="reference-external">↗</span></a>)}</div></section> : null;
    })}
    <p className="muted small reference-credit">Independent reference links. All videos and course materials belong to their respective creators. Links open in your browser and require internet access. OpenGate is not affiliated with StudioBinder.</p>
  </section>;
}
