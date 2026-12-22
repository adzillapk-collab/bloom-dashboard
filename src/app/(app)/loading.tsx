/** Shown instantly while a page loads, so clicks always feel like they did something. */
export default function Loading() {
  return (
    <>
      <header className="top">
        <div className="sk h-5 w-44" />
      </header>
      <div className="content">
        <div className="campaigns">
          {[0, 1, 2].map((i) => (
            <div key={i} className="cc">
              <div className="sk !h-[168px] !rounded-[13px]" />
              <div className="cc-body">
                <div className="sk w-40" />
                <div className="sk mt-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
