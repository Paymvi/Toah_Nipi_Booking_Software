import { getContactEmails } from "./portalEmail.js";

/*
  Imported sheets sometimes hold several people in one cell ("Jane / John").
  These read such cells; the stored text itself is never rewritten.
*/

const PHONE_PATTERN = /(?<!\d)(?:\+?1[\s.-]*)?\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}(?!\d)/g;

// Ten-digit US numbers found in the text, without duplicates.
export function getContactPhones(text) {
  const numbers = String(text ?? "").match(PHONE_PATTERN) || [];
  return [...new Set(numbers.map((number) => number.replace(/\D/g, "").slice(-10)))];
}

function getContactNames(text) {
  const names = String(text ?? "")
    .split(/[\n;/|&]+|\s+and\s+/i)
    .flatMap((part) => {
      // "Jane Doe, John Roe" is two people; "Doe, Jane" and "Jane Doe, Pastor" are one.
      const pieces = part.split(",").map((piece) => piece.trim()).filter(Boolean);
      return pieces.every((piece) => /\s/.test(piece)) ? pieces : [part.trim()];
    })
    .filter(Boolean);
  return [...new Set(names)];
}

/*
  One entry per person, only when the cells line up (two names, two emails
  and two or no phones). Anything else stays one entry, so nobody is given
  another person's email. Each entry's emails/phones are its matching keys;
  null means the cell is ambiguous and must only match as a whole.
*/
export function splitContactCells({ contactName, email, phone }) {
  const names = getContactNames(contactName);
  const emails = getContactEmails(email);
  const phones = getContactPhones(phone);

  const linesUp = (found, cell) => found.length === names.length || !String(cell ?? "").trim();
  if (
    names.length > 1 &&
    (emails.length || phones.length) &&
    linesUp(emails, email) &&
    linesUp(phones, phone)
  ) {
    return names.map((name, index) => ({
      contactName: name,
      email: emails[index] || "",
      phone: phones[index] ? formatPhoneInput(phones[index]) : "",
      emails: emails.slice(index, index + 1),
      phones: phones.slice(index, index + 1),
    }));
  }

  const onePerson = names.length <= 1 || (emails.length <= 1 && phones.length <= 1);
  return [{
    contactName, email, phone,
    emails: onePerson && emails.length ? emails : null,
    phones: onePerson && phones.length ? phones : null,
  }];
}

// Formats one US number while typing. Several numbers, or a number with a note, stay as written.
export function formatPhoneInput(value) {
  const text = String(value ?? "");
  let digits = text.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length > 10 || /[^\d\s().+-]/.test(text)) return toSingleLine(text);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}

// One-line inputs drop line breaks, which would glue two people together.
export function toSingleLine(value) {
  return String(value ?? "").replace(/\s*[\r\n]+\s*/g, "; ");
}

// The stored text when the input still shows it unchanged, otherwise what was typed.
export function keepUneditedCell(stored, typed) {
  return typed.trim() === toSingleLine(stored).trim() ? String(stored ?? "").trim() : typed.trim();
}
