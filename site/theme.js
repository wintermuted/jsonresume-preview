// Applies the Wintermuted UI dark tokens when the system prefers a dark color scheme. It loads in
// the <head> so the page doesn't flash light first.
const dark = matchMedia("(prefers-color-scheme: dark)");
const apply = () => {
  document.documentElement.dataset.theme = dark.matches ? "dark" : "light";
};
apply();
dark.addEventListener("change", apply);
