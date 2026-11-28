// Administrar usuarios (FR-031 a FR-035).
import { ERASED_DATA } from "../../domain/erase-user.js";
import { maxSections, type Role, type Section } from "../../domain/permissions.js";
import type { UserStatus } from "../../domain/users.js";
import type { User } from "../../storage/repositories/users.js";
import type { SessionContext } from "../router.js";
import { html, type SafeHtml } from "./html.js";
import { page, SECTION_LINKS } from "./layout.js";

export const ROLE_LABELS: Readonly<Record<Role, string>> = { user: "Usuario", admin: "Administrador" };

const STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  active: "Activa",
  deactivated: "Dada de baja",
  erased: "Eliminada",
};

/** Avisos que llegan por `?aviso=` tras redirigir. */
export const ADMIN_NOTICES: Readonly<Record<string, string>> = {
  cambio:
    "Otro administrador cambió a esta persona mientras editabas; se guardó tu versión. Revisa que quede como esperabas.",
};

export interface AdminUserRow {
  readonly user: User;
  readonly sections: readonly Section[];
}

export interface NewUserValues {
  readonly email: string;
  readonly name: string;
  readonly role: string;
}

function csrf(session: SessionContext): SafeHtml {
  return html`<input type="hidden" name="_csrf" value="${session.csrfToken}">`;
}

function version(user: User): SafeHtml {
  return html`<input type="hidden" name="version" value="${user.updatedAt}">`;
}

function sectionsForm(session: SessionContext, row: AdminUserRow): SafeHtml {
  const { user } = row;
  return html`<form method="post" action="/admin/users/${user.id}/sections" class="sections">
    ${csrf(session)}${version(user)}
    <fieldset><legend>Secciones</legend>
    ${maxSections(user.role).map((s) => {
      // FR-032c: un administrador siempre conserva Administrar usuarios.
      const locked = user.role === "admin" && s === "admin_users";
      return html`<label><input type="checkbox" name="sections" value="${s}"
        ${row.sections.includes(s) ? "checked" : ""} ${locked ? "disabled" : ""}> ${SECTION_LINKS[s].label}</label>`;
    })}
    </fieldset>
    <button type="submit">Guardar secciones</button>
  </form>`;
}

function roleForm(session: SessionContext, user: User): SafeHtml {
  const other: Role = user.role === "admin" ? "user" : "admin";
  return html`<form method="post" action="/admin/users/${user.id}/role">
    ${csrf(session)}${version(user)}<input type="hidden" name="role" value="${other}">
    <button type="submit">Cambiar a ${ROLE_LABELS[other]}</button>
  </form>`;
}

function statusForms(session: SessionContext, user: User): SafeHtml {
  const toggle =
    user.status === "active"
      ? html`<form method="post" action="/admin/users/${user.id}/deactivate">${csrf(session)}${version(user)}
        <button type="submit">Dar de baja</button></form>`
      : html`<form method="post" action="/admin/users/${user.id}/reactivate">${csrf(session)}${version(user)}
        <button type="submit">Reactivar</button></form>`;
  return html`${toggle}<a href="/admin/users/${user.id}/erase">Eliminar definitivamente…</a>`;
}

function userRow(session: SessionContext, row: AdminUserRow): SafeHtml {
  const { user } = row;
  if (user.status === "erased") {
    return html`<tr><td data-label="Nombre">${user.name}</td><td data-label="Correo">—</td>
      <td data-label="Rol">${ROLE_LABELS[user.role]}</td><td data-label="Estado">${STATUS_LABELS.erased}</td>
      <td data-label="Nota" colspan="2">Sin datos; si vuelve, se le da de alta como cuenta nueva.</td></tr>`;
  }
  // data-label: en pantallas angostas cada fila se muestra como tarjeta y la celda dice qué campo es.
  return html`<tr>
    <td data-label="Nombre">${user.name}</td><td data-label="Correo">${user.email}</td>
    <td data-label="Rol">${ROLE_LABELS[user.role]}</td>
    <td data-label="Estado">${STATUS_LABELS[user.status]}</td>
    <td data-label="Secciones">${sectionsForm(session, row)}</td>
    <td data-label="Acciones" class="actions">${roleForm(session, user)}${statusForms(session, user)}</td>
  </tr>`;
}

export function adminUsersPage(input: {
  readonly session: SessionContext;
  readonly rows: readonly AdminUserRow[];
  readonly error?: string;
  readonly notice?: string;
  readonly values?: NewUserValues;
}): SafeHtml {
  const v = input.values ?? { email: "", name: "", role: "user" };
  return page(
    "Administrar usuarios",
    input.session,
    html`<h1>Administrar usuarios</h1>
    ${input.error === undefined ? "" : html`<p class="alert" role="alert">${input.error}</p>`}
    ${input.notice === undefined ? "" : html`<p class="alert" role="status">${input.notice}</p>`}
    <h2>Dar de alta</h2>
    <form method="post" action="/admin/users" class="new-user">
      ${csrf(input.session)}
      <label>Correo de Google <input type="email" name="email" value="${v.email}" required></label>
      <label>Nombre <input type="text" name="name" value="${v.name}" maxlength="100" required></label>
      <label>Rol <select name="role">
        <option value="user" ${v.role === "admin" ? "" : "selected"}>Usuario</option>
        <option value="admin" ${v.role === "admin" ? "selected" : ""}>Administrador</option>
      </select></label>
      <button type="submit">Dar de alta</button>
    </form>
    <h2>Personas</h2>
    <div class="table-scroll"><table class="admin-users">
      <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Secciones</th><th>Acciones</th></tr></thead>
      <tbody>${input.rows.map((row) => userRow(input.session, row))}</tbody>
    </table></div>`,
    { current: "admin_users" },
  );
}

export function eraseConfirmPage(input: {
  readonly session: SessionContext;
  readonly user: User;
  readonly error?: string;
}): SafeHtml {
  const { user } = input;
  return page(
    "Eliminar definitivamente",
    input.session,
    html`<h1>Eliminar definitivamente a ${user.name}</h1>
    ${input.error === undefined ? "" : html`<p class="alert" role="alert">${input.error}</p>`}
    <p>Se borrará:</p>
    <ul>${ERASED_DATA.map((item) => html`<li>${item}</li>`)}</ul>
    <p><strong>Esto no se puede deshacer.</strong> La cuenta queda dada de baja y sin datos recuperables;
    solo se conservan los registros de auditoría. Si la persona vuelve, se le da de alta como cuenta nueva.</p>
    <form method="post" action="/admin/users/${user.id}/erase">
      ${csrf(input.session)}
      <label>Para confirmar, escribe su correo (${user.email})
        <input type="text" name="confirm" autocomplete="off" required></label>
      <button type="submit">Eliminar definitivamente</button> <a href="/admin/users">Cancelar</a>
    </form>`,
    { current: "admin_users" },
  );
}
