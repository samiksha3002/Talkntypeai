// IK title accepts words/phrases and Boolean operators. Keep both names in
// one title filter so their position in the title does not imply a party role.
export function partyTitleQuery(first, second = '') {
  const normalize = value => String(value ?? '').replace(/\s+/g, ' ').trim();
  const names = [normalize(first), normalize(second)];
  if (!names[0]) throw new Error('Enter a party name.');
  // Do not let a name terminate its phrase or introduce query syntax.
  if (names.some(name => /["\\\x00-\x1f]/.test(name))) {
    throw new Error('Party names cannot contain double quotes, backslashes, or control characters.');
  }
  return `title: ${names.filter(Boolean).map(name => `"${name}"`).join(' ANDD ')}`;
}
