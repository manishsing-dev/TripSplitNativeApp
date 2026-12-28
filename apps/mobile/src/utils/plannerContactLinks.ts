const clean = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

export function contactPhoneHref(value: unknown): string | undefined {
  const phone = clean(value);
  if (!/^[+0-9 ()-]+$/.test(phone)) return undefined;
  const digits = phone.replace(/[ ()-]+/g, '');
  return /^\+?[0-9]{2,15}$/.test(digits) ? `tel:${digits}` : undefined;
}

export function contactEmailHref(value: unknown): string | undefined {
  const email = clean(value);
  return email.length <= 254 &&
    /^[A-Za-z0-9._+\-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(
      email,
    )
    ? `mailto:${email}`
    : undefined;
}
