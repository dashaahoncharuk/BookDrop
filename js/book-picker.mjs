import { normalizeTag } from "./book-similarity.mjs";

export function createBookPicker(input, books, order, searchable, onChange) {
  const list = document.getElementById(input.getAttribute("aria-controls"));
  const status = document.getElementById(`${input.id}-status`);
  const clear = document.getElementById(`${input.id}-clear`);
  const label = (index) => `${books[index].title} — ${books[index].author}`;
  let value = null;
  let options = [];
  let active = -1;

  function highlight(position) {
    list.children[active]?.setAttribute("aria-selected", "false");
    active = position;
    const option = list.children[active];
    if (option) {
      option.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", option.id);
      const top = option.offsetTop;
      const bottom = top + option.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    } else input.removeAttribute("aria-activedescendant");
  }

  function close() {
    list.hidden = true;
    status.textContent = "";
    input.setAttribute("aria-expanded", "false");
    highlight(-1);
    input.value = value === null ? "" : label(value);
  }

  function set(index) {
    value = index;
    input.value = value === null ? "" : label(value);
    clear.hidden = value === null;
    close();
    onChange();
  }

  function show() {
    const query = value !== null && input.value === label(value) ? "" : normalizeTag(input.value);
    const words = query.split(/\s+/);
    const matches = order.filter((index) => words.every((word) => searchable[index].includes(word)));
    options = matches.slice(0, 8);
    highlight(-1);
    list.replaceChildren(...options.map((index, position) => {
      const item = document.createElement("li");
      item.id = `${input.id}-option-${position}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.textContent = label(index);
      item.addEventListener("mousedown", (event) => event.preventDefault());
      item.addEventListener("click", () => { set(index); input.focus(); });
      return item;
    }));
    list.hidden = !options.length;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", String(!list.hidden));
    status.textContent = !matches.length ? "Книг за цим запитом немає."
      : matches.length > options.length ? `Показано ${options.length} із ${matches.length}. Уточни пошук.` : `Знайдено книг: ${matches.length}.`;
  }

  input.addEventListener("input", show);
  input.addEventListener("focus", () => {
    if (value !== null) input.select();
  });
  input.addEventListener("blur", () => close());
  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (list.hidden) show();
      if (options.length) highlight(active === -1 ? (event.key === "ArrowDown" ? 0 : options.length - 1)
        : Math.min(options.length - 1, Math.max(0, active + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter" && !list.hidden && (active >= 0 || options.length === 1)) {
      set(options[Math.max(0, active)]);
    } else if (event.key === "Escape" && (!list.hidden || status.textContent)) {
      close();
      event.stopPropagation();
    } else return;
    event.preventDefault();
  });
  clear.addEventListener("click", () => { set(null); input.focus(); });

  return { get value() { return value; }, set, focus: () => input.focus() };
}
