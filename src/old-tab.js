// A tab that was opened as one account must not act for another that was switched to later (flisk-sh/connectors ADR 0133, rule 3).
// Every form, button and call of a signed-in page carries the GitHub id it was drawn for, and a change with another id is refused. A page without
// an id is from before this check.
export const isOldTab = (url, session) => Boolean(session) && url.searchParams.has('as') && url.searchParams.get('as') !== String(session.id);
export const forAccount = (page, id) => page
  .replace(/((?:<form\b[^>]*? method="post" |<button\b[^>]*? form)action="\/[^"?#]*)(?=["#])/g, `$1?as=${id}`)
  .replace('<span data-flisk-login>', `<span data-flisk-login data-flisk-as="${id}">`)
  .replace(/(fetch\('\/console\/[a-z]+)'/g, `$1?as=${id}'`);
