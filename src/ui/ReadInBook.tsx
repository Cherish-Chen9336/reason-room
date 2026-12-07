import { BOOKS, type ReadInBook } from '../content/types.ts'

/** The "Read in the book" box: page pointers to the owner's own copy. Shows nothing if there are none. */
export function ReadInBookBox({ refs }: { refs?: ReadInBook[] }) {
  if (!refs || refs.length === 0) return null
  return (
    <aside className="read-in-book">
      <h2>Read in the book</h2>
      <ul>
        {refs.map((r) => (
          <li key={`${r.book}-${r.chapter}-${r.pages}`}>
            <strong>
              {BOOKS[r.book].title}, edition {r.edition}, chapter {r.chapter}, pages {r.pages}
            </strong>
            <br />
            {r.note}
          </li>
        ))}
      </ul>
    </aside>
  )
}
