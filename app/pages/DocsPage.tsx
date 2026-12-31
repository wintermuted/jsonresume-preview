import { AppDocument } from "./AppDocument.tsx";
import { DocsContent } from "./DocsContent.tsx";
import { Footer } from "./Footer.tsx";

export function DocsPage() {
  return (
    <AppDocument title="Docs | JSON Resume Editor" current="docs" footer={<Footer />}>
      <main id="main" className="docs-layout">
        <DocsContent />
      </main>
    </AppDocument>
  );
}
