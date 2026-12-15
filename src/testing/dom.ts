import { ComponentFixture } from '@angular/core/testing';

export function all<T extends Element = HTMLElement>(root: ParentNode, selector: string): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

/** Bouton dont le texte (ou l'aria-label) contient `text`. */
export function button(root: ParentNode, text: string | RegExp): HTMLButtonElement {
  const match = (raw: string | null | undefined) => {
    const s = raw?.replace(/\s+/g, ' ').trim();
    return !!s && (typeof text === 'string' ? s.includes(text) : text.test(s));
  };
  const found = all<HTMLButtonElement>(root, 'button').find(
    (b) => match(b.textContent) || match(b.getAttribute('aria-label')),
  );
  if (!found) throw new Error(`Bouton introuvable : ${String(text)}`);
  return found;
}

export function text(root: Element): string {
  return (root.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export async function click(fixture: ComponentFixture<unknown>, el: HTMLElement): Promise<void> {
  el.click();
  await settle(fixture);
}

export async function type(fixture: ComponentFixture<unknown>, input: HTMLInputElement, value: string): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await settle(fixture);
}

export async function choose(fixture: ComponentFixture<unknown>, select: HTMLSelectElement, value: string): Promise<void> {
  select.value = value;
  select.dispatchEvent(new Event('change'));
  await settle(fixture);
}

/** Laisse Angular (zoneless) et les promesses se stabiliser. */
export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await fixture.whenStable();
    fixture.detectChanges();
    await Promise.resolve();
  }
}
