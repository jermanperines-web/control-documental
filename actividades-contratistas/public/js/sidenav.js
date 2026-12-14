// Comportamiento del panel lateral de secciones (estilo Tazki): expandir/contraer
// cada grupo, contraer todo el panel a un riel de iconos, y filtrar por texto.
// No depende de Firestore ni de app.js: solo togglea clases/atributos sobre el
// <aside class="sidenav">. Los botones de pestaña (role=tab) siguen siendo los
// mismos ids que usa app.js para mostrar/ocultar secciones; esto no los toca.
const nav = document.querySelector(".sidenav");
if (nav) {
  const toggleAll = document.getElementById("svToggle");
  const groups = [...nav.querySelectorAll("[data-sv-group]")];

  function applyGroupState(g) {
    const collapsed = g.dataset.userCollapsed === "1";
    g.classList.toggle("is-collapsed", collapsed);
    g.querySelector(".sidenav-gh")?.setAttribute("aria-expanded", String(!collapsed));
  }

  groups.forEach((g) => {
    const gh = g.querySelector(".sidenav-gh");
    gh.addEventListener("click", () => {
      if (nav.classList.contains("is-rail")) {
        nav.classList.remove("is-rail");
        toggleAll.setAttribute("aria-expanded", "true");
        toggleAll.textContent = "‹";
        localStorage.setItem("sidenav-rail", "0");
        g.dataset.userCollapsed = "";
        applyGroupState(g);
        return;
      }
      g.dataset.userCollapsed = g.dataset.userCollapsed === "1" ? "" : "1";
      applyGroupState(g);
    });
  });

  toggleAll?.addEventListener("click", () => {
    const collapsed = nav.classList.toggle("is-rail");
    toggleAll.setAttribute("aria-expanded", String(!collapsed));
    toggleAll.textContent = collapsed ? "›" : "‹";
    toggleAll.title = collapsed ? "Expandir panel" : "Contraer panel";
    localStorage.setItem("sidenav-rail", collapsed ? "1" : "0");
  });
  if (localStorage.getItem("sidenav-rail") === "1") toggleAll?.click();

  const q = document.getElementById("svQ");
  q?.addEventListener("input", () => {
    const term = q.value.trim().toLowerCase();
    groups.forEach((g) => {
      if (!term) { g.hidden = false; g.querySelectorAll('[role="tab"]').forEach((b) => (b.hidden = false)); applyGroupState(g); return; }
      const items = [...g.querySelectorAll('[role="tab"]')];
      const groupLabel = g.querySelector(".sidenav-gl")?.textContent.toLowerCase() || "";
      let anyMatch = groupLabel.includes(term);
      items.forEach((btn) => {
        const match = groupLabel.includes(term) || btn.textContent.toLowerCase().includes(term);
        btn.hidden = !match;
        if (match) anyMatch = true;
      });
      g.hidden = !anyMatch;
      if (anyMatch) g.classList.remove("is-collapsed");
    });
  });
}
