// Links for suggesting a corrected name. No DOM.
// Only the term itself goes into the link: Latin name, current Serbian name, where it is. Nothing about the user.

export const FEEDBACK = {
  // GitHub issue form (needs a GitHub account). Field ids match .github/ISSUE_TEMPLATE/ispravka-naziva.yml
  issueUrl: 'https://github.com/bbojic2049/anatomija-3d/issues/new',
  issueTemplate: 'ispravka-naziva.yml',
  // Online form that needs no account. Empty until the form exists.
  // formUrl: the form's address. formFields: the form's pre-fill parameter name for each value, or null.
  formUrl: '',
  formFields: { latin: null, current: null, where: null },
};

// rec: {en, la}; display: result of displayName(); where: e.g. "Skelet" or "Ramena kost (obeležje)"
// Returns {issue, form} - form is '' when no form is configured.
export function correctionLinks(rec, display, where, cfg = FEEDBACK) {
  const latin = rec.la || rec.en;
  const current = display.hasSr ? display.primary : '';
  const q = new URLSearchParams({
    template: cfg.issueTemplate,
    title: `Ispravka naziva: ${latin}`,
    latin: `${latin} (${rec.en})`,
    trenutni: current || '(nema srpskog naziva)',
    gde: where || '',
  });
  let form = '';
  if (cfg.formUrl) {
    const u = new URL(cfg.formUrl);
    const f = cfg.formFields || {};
    if (f.latin) u.searchParams.set(f.latin, `${latin} (${rec.en})`);
    if (f.current) u.searchParams.set(f.current, current || '(nema srpskog naziva)');
    if (f.where) u.searchParams.set(f.where, where || '');
    form = u.toString();
  }
  return { issue: `${cfg.issueUrl}?${q.toString()}`, form };
}
