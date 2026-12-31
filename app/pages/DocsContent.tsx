// The usage docs, on the app's /docs page and the project site's /docs/ page. Edit the docs here.
export function DocsContent() {
  return (
    <>
      <nav className="docs-toc" aria-labelledby="toc-title">
        <h2 id="toc-title">On this page</h2>
        <ol>
          <li>
            <a href="#run">Run it</a>
          </li>
          <li>
            <a href="#options">Command-line options</a>
          </li>
          <li>
            <a href="#edit">Edit your resume</a>
          </li>
          <li>
            <a href="#sections">Add a section</a>
          </li>
          <li>
            <a href="#save">Save, discard and conflicts</a>
          </li>
          <li>
            <a href="#preview">Preview and themes</a>
          </li>
          <li>
            <a href="#panes">Panes and layout</a>
          </li>
          <li>
            <a href="#privacy">What stays on your machine</a>
          </li>
          <li>
            <a href="#api">Use it from your own build</a>
          </li>
        </ol>
      </nav>
      <article className="docs">
        <h1>Usage</h1>
        <p className="lede">
          JSON Resume Editor is a command-line tool that opens a{" "}
          <a href="https://jsonresume.org/">JSON Resume</a> file in a local editor and preview. This
          page covers everything it does.
        </p>
        <section id="run" aria-labelledby="run-title">
          <h2 id="run-title">Run it</h2>
          <p>
            You need <a href="https://nodejs.org/">Node.js</a> 24 or later, with npm. From the
            folder that holds your resume, run:
          </p>
          <pre>
            <code>
              {
                "npx --package github:wintermuted/jsonresume-preview jsonresume-preview ./resume.json"
              }
            </code>
          </pre>
          <p>
            Open the address the terminal prints, such as <code>http://localhost:5173/</code>. Its
            pages are linked from the bar at the top, and the logo and name there lead back to the
            home page:
          </p>
          <dl className="options">
            <dt>
              Dashboard (<code>/dashboard</code>)
            </dt>
            <dd>
              Shows the render status and errors, links to the rendered resume, and describes the
              file.
            </dd>
            <dt>
              Edit data (<code>/edit</code>)
            </dt>
            <dd>Opens the editor.</dd>
            <dt>
              Docs (<code>/docs</code>)
            </dt>
            <dd>These docs, served by the tool so they work offline.</dd>
          </dl>
          <p>
            Stop the server with <kbd>Ctrl</kbd>+<kbd>C</kbd>.
          </p>
          <p>
            Without a file name, it opens <code>resume.json</code> in the current folder. To try it
            without a resume of your own, clone the{" "}
            <a href="https://github.com/wintermuted/jsonresume-preview">repository</a>, run{" "}
            <code>npm ci</code>, then run <code>node cli.mjs example.json</code> to open a fictional
            example.
          </p>
        </section>
        <section id="options" aria-labelledby="options-title">
          <h2 id="options-title">Command-line options</h2>
          <pre>
            <code>{"jsonresume-preview [--theme <name>] [resume.json]"}</code>
          </pre>
          <dl className="options">
            <dt>
              <code>-t</code>, <code>--theme &lt;name&gt;</code>
            </dt>
            <dd>
              The theme to start with, such as <code>even</code> or{" "}
              <code>jsonresume-theme-even</code>. The default is <code>pico</code>. You can switch
              themes later from the Preview pane.
            </dd>
            <dt>
              <code>--dev</code>
            </dt>
            <dd>
              Reloads open pages when the tool's own editor and dashboard files change. It's for
              working on this tool, not on your resume.
            </dd>
            <dt>
              <code>-h</code>, <code>--help</code>
            </dt>
            <dd>Shows the usage.</dd>
          </dl>
        </section>
        <section id="edit" aria-labelledby="edit-title">
          <h2 id="edit-title">Edit your resume</h2>
          <p>
            <strong>Edit data</strong> shows each section of your resume as a form, such as Basics,
            Work and Education. The sidebar lists the sections and their entries; select one to jump
            to it.
          </p>
          <ul>
            <li>
              Select a section's title to collapse or expand it, or use{" "}
              <strong>Collapse all</strong> and <strong>Expand all</strong>. The editor remembers
              which sections you collapsed.
            </li>
            <li>
              In a list, such as your jobs, add an entry at the end of the list, move an entry up or
              down with the arrow buttons, or remove it with the &times; button.
            </li>
            <li>
              Fields you leave empty aren't written to the file, so the JSON stays as clean as you
              wrote it.
            </li>
          </ul>
        </section>
        <section id="sections" aria-labelledby="sections-title">
          <h2 id="sections-title">Add a section</h2>
          <p>
            The editor shows only the sections your resume already has. To add another one from the{" "}
            <a href="https://jsonresume.org/schema">JSON Resume schema</a>, such as Education,
            Skills, Projects or Languages, select it under <strong>Add a section</strong> at the top
            of the form.
          </p>
          <p>
            The new section goes where the schema puts it, with the schema's fields and its first
            entry open, ready to fill in. A section you add but don't fill in isn't saved.
          </p>
        </section>
        <section id="save" aria-labelledby="save-title">
          <h2 id="save-title">Save, discard and conflicts</h2>
          <p>The icon buttons in the editor's toolbar are, from left to right:</p>
          <dl className="options">
            <dt>Preview (eye icon)</dt>
            <dd>Shows or hides the rendered resume next to the form.</dd>
            <dt>JSON (braces icon)</dt>
            <dd>
              Shows or hides the JSON pane, which shows either the whole file that Save will write
              or a diff of your unsaved changes against the file on disk.
            </dd>
            <dt>Discard changes</dt>
            <dd>Throws away your unsaved edits and shows the file as it is on disk.</dd>
            <dt>
              Save (<kbd>Ctrl</kbd>+<kbd>S</kbd>)
            </dt>
            <dd>Writes your edits to the JSON file. Nothing else is written.</dd>
          </dl>
          <p>
            Hover over any icon to see its name. The browser asks before you leave the page with
            unsaved edits.
          </p>
          <p>
            If the file changes on disk while you edit, for example because you changed it in
            another editor, the editor reloads it when you have no unsaved edits. If you do, it
            warns you instead and lets you choose: reload the file from disk and lose your unsaved
            edits, or keep your edits and replace the file when you save.
          </p>
        </section>
        <section id="preview" aria-labelledby="preview-title">
          <h2 id="preview-title">Preview and themes</h2>
          <p>
            The Preview pane renders your resume with a{" "}
            <a href="https://jsonresume.org/themes/">JSON Resume theme</a> as you type, before you
            save, and keeps its scroll position as it updates.
          </p>
          <p>
            Pick a theme from the <strong>Theme</strong> list in the pane. It switches the preview
            and the dashboard's rendered HTML. The theme isn't saved anywhere: the next time you
            start the tool, it uses the default or the one you pass with <code>--theme</code>.
          </p>
          <p>
            The Pico, Even and Wintermuted themes are bundled. To use another theme, install its{" "}
            <code>jsonresume-theme-*</code> package next to your resume, in its folder or a parent
            folder's <code>node_modules</code>, and it appears in the list:
          </p>
          <pre>
            <code>{"npm install jsonresume-theme-elegant"}</code>
          </pre>
          <p className="note">
            Themes are code that runs on your machine. Install only themes you trust.
          </p>
        </section>
        <section id="panes" aria-labelledby="panes-title">
          <h2 id="panes-title">Panes and layout</h2>
          <ul>
            <li>With a pane open, the editor and its panes span the full width of the window.</li>
            <li>
              On screens at least 1440 pixels wide, the JSON and Preview panes can be open side by
              side next to the form. On narrower screens, opening one closes the other.
            </li>
            <li>
              Drag the grip on the divider in front of a pane to resize it, or focus the divider and
              use the arrow keys. Double-click a divider to reset that pane's width.
            </li>
            <li>
              The editor remembers which panes were open and how wide they were in this browser.
            </li>
            <li>
              Use the footer's Theme menu to choose automatic, light or dark appearance. This is
              separate from the resume preview's theme.
            </li>
          </ul>
        </section>
        <section id="privacy" aria-labelledby="privacy-title">
          <h2 id="privacy-title">What stays on your machine</h2>
          <ul>
            <li>
              The server listens only on your own computer, so other devices on your network can't
              open it.
            </li>
            <li>It writes only the JSON file you opened, and only when you save.</li>
            <li>
              Themes render in a sandboxed frame that can't read or save your files, even though
              their scripts run.
            </li>
            <li>The tool sends nothing to any server. A theme may load its own fonts or styles.</li>
          </ul>
        </section>
        <section id="api" aria-labelledby="api-title">
          <h2 id="api-title">Use it from your own build</h2>
          <p>
            The package exports <code>startPreview</code>, which puts the same editor and preview in
            front of your own resume build.{" "}
            <a href="https://github.com/wintermuted/cv">wintermuted/cv</a> uses it with its own
            renderer and PDF and Word outputs.
          </p>
          <p>
            The CLI writes long-form HTML as <code>resume-long.html</code> and serves it at{" "}
            <code>/resume-long.html</code>. Custom <code>renderOutput</code> integrations should
            write that same filename into the supplied output directory. If a render generation
            contains <code>long-form.html</code> but not <code>resume-long.html</code>,{" "}
            <code>startPreview</code> serves it at <code>/resume-long.html</code> and logs a
            deprecation warning once per server run. <code>/long-form.html</code> still returns 404.
            Short-form HTML and PDF and Word downloads keep their existing filenames.
          </p>
          <pre>
            <code>{'import { startPreview } from "@wintermuted/jsonresume-preview";'}</code>
          </pre>
          <p>For the editor's Preview pane, it takes three optional settings:</p>
          <dl className="options">
            <dt>
              <code>renderPreview(&#123; documents, theme &#125;)</code>
            </dt>
            <dd>
              Returns HTML for unsaved edits. <code>documents</code> maps each document id, such as{" "}
              <code>resume</code>, to its data. Without it, the pane shows the last build of the
              saved files and reloads after each rebuild.
            </dd>
            <dt>
              <code>themes</code>
            </dt>
            <dd>
              A list of <code>&#123; id, label &#125;</code> to offer in the pane. The picker is
              hidden when there are fewer than two.
            </dd>
            <dt>
              <code>theme</code>
            </dt>
            <dd>
              The id to start with. Switching themes rebuilds the output, and{" "}
              <code>renderOutput</code> receives the active <code>theme</code>.
            </dd>
          </dl>
          <p>
            The <a href="https://github.com/wintermuted/jsonresume-preview#readme">README</a> covers
            the other settings and how to develop the tool.
          </p>
        </section>
      </article>
    </>
  );
}
