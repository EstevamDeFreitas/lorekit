import { Directive, input } from '@angular/core';

/** Keeps native form, keyboard and indeterminate behavior while allowing a local accent. */
@Directive({
  selector: 'input[type=checkbox][app-checkbox]',
  host: { '[style.--checkbox-accent]': 'accentColor()' },
})
export class CheckboxDirective {
  readonly accentColor = input<string | undefined>(undefined, { alias: 'app-checkbox' });
}
