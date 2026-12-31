import { AppDocument } from "./AppDocument.tsx";
import { Features } from "./Features.tsx";
import { Footer } from "./Footer.tsx";

export function HomePage() {
  return (
    <AppDocument
      title="JSON Resume Editor"
      current="home"
      bodyClass="home-page"
      footer={<Footer />}
    >
      <main id="main" className="home">
        <section className="home-hero" aria-labelledby="hero-title">
          <div className="home-hero-copy">
            <h1 id="hero-title">Edit your resume and see it as you type</h1>
            <p className="lede">
              Edit your JSON Resume, preview it in your favorite theme, and save it locally.
            </p>
            <div className="actions">
              <a className="wm-btn wm-btn-primary" href="/edit">
                Open the editor
              </a>{" "}
              <a className="wm-btn" href="/docs">
                Read the docs
              </a>
            </div>
          </div>
          <img
            className="home-hero-icon"
            src="/__resume-preview/favicon.svg"
            alt=""
            width="256"
            height="256"
          />
        </section>

        <details className="home-features">
          <summary>Explore all features</summary>
          <Features />
        </details>
      </main>
    </AppDocument>
  );
}
