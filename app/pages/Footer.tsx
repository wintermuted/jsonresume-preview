// The footer on every page of the app and the project site.
export function Footer() {
  return (
    <footer className="global-footer">
      <nav className="site-footer-nav" aria-label="Site information">
        <span>
          Proudly built in the{" "}
          <a href="https://en.wikipedia.org/wiki/Cascadia_(bioregion)">Cascadia bioregion</a> with{" "}
          <a href="https://jnyeholt.dev/about/website">open-source tools</a>.
        </span>
        <div className="footer-actions">
          <a href="https://github.com/wintermuted/jsonresume-preview">GitHub</a>
          <div className="theme-chooser">
            <select data-theme-select="" aria-label="Theme" disabled>
              <option value="auto">Auto</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>
      </nav>
    </footer>
  );
}
