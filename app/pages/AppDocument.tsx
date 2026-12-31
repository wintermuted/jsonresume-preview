// The bar at the top of the app's pages. The dashboard and editor HTML shells repeat its markup.
import type { ReactNode } from "react";

export type AppPage = "home" | "dashboard" | "edit" | "docs";

const links: { page: AppPage; href: string; label: string }[] = [
  { page: "dashboard", href: "/dashboard", label: "Dashboard" },
  { page: "edit", href: "/edit", label: "Edit data" },
  { page: "docs", href: "/docs", label: "Docs" },
];

export function AppNav({ current }: { current: AppPage }) {
  return (
    <nav className="site-nav" aria-label="JSON Resume Editor">
      <a className="site-nav-brand" href="/" aria-current={current === "home" ? "page" : undefined}>
        <img src="/__resume-preview/favicon.svg" alt="" width="24" height="24" />
        JSON Resume Editor
      </a>
      <ul>
        {links.map(({ page, href, label }) => (
          <li key={page}>
            <a href={href} aria-current={current === page ? "page" : undefined}>
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The document around the app's static pages: its head, the skip link, the nav and the footer. */
export function AppDocument(props: {
  title: string;
  current: AppPage;
  bodyClass?: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const { title, current, bodyClass, children, footer } = props;
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" type="image/svg+xml" href="/__resume-preview/favicon.svg" />
        <title>{title}</title>
        <link rel="stylesheet" href="/__resume-preview/pages.css" />
        <script src="/__resume-preview/ui-theme.js"></script>
        <script type="module" src="/__resume-preview/app/pages.js"></script>
      </head>
      <body className={bodyClass}>
        <a className="skip-link" href="#main">
          Skip to the content
        </a>
        <AppNav current={current} />
        {children}
        {footer}
      </body>
    </html>
  );
}
