// The feature list, on the app's home page and the project site's landing page.
export function Features() {
  return (
    <section className="features" aria-labelledby="features-title">
      <h2 id="features-title">What it does</h2>
      <ul className="feature-list">
        <li>
          <h3>A form for every section</h3>
          <p>
            Edit basics, work, education, skills and the rest of the{" "}
            <a href="https://jsonresume.org/schema">JSON Resume schema</a> without hand-writing
            JSON. Add a missing section in one click, in the schema's order.
          </p>
        </li>
        <li>
          <h3>A live preview in any theme</h3>
          <p>
            The preview updates before you save and keeps its scroll position. Switch between Pico,
            Even, Wintermuted and any other theme installed next to your resume.
          </p>
        </li>
        <li>
          <h3>Form, JSON and preview side by side</h3>
          <p>
            On wide screens, see the JSON that Save will write and the rendered resume next to the
            form, and drag the dividers to size each pane.
          </p>
        </li>
        <li>
          <h3>Saves you can check</h3>
          <p>
            Review a diff before you save. If the file changed on disk while you were editing, the
            editor shows the conflict instead of overwriting it.
          </p>
        </li>
        <li>
          <h3>Stays on your machine</h3>
          <p>
            The server listens on your computer only, and themes render in a sandboxed frame that
            can't read or save your files.
          </p>
        </li>
        <li>
          <h3>Part of your own build</h3>
          <p>
            Import <code>startPreview</code> to put the editor and preview in front of a resume
            build of your own, with your renderer and your themes.
          </p>
        </li>
      </ul>
    </section>
  );
}
