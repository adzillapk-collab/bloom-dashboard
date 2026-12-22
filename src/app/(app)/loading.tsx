/** Shown instantly while a page loads, so clicks always feel like they did something. */
export default function Loading() {
  return (
    <>
      <header className="top">
        <div className="sk w-40" />
      </header>
      <div className="content">
        <div className="metrics">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="metric">
              <div className="sk w-24" />
              <div className="sk mt-3 h-6 w-12" />
            </div>
          ))}
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="panel p-3">
              <div className="sk w-20" />
              <div className="sk mt-3 w-40" />
              <div className="sk mt-2 w-28" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
