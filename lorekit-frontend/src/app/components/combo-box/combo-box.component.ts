import {
  ChangeDetectionStrategy,
  Component,
  contentChildren,
  Directive,
  effect,
  forwardRef,
  output,
  computed,
  ElementRef,
  inject,
  input,
  model,
  signal,
  ViewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { DOCUMENT } from '@angular/common';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';

/** Declares an option with its original value type, including numbers and null. */
@Directive({ selector: 'app-combo-option' })
export class ComboOptionDirective {
  readonly value = input.required<unknown>();
  readonly label = input.required<string>();
}

@Component({
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ComboBoxComponent), multi: true }],
  imports: [OverlayModule],
  selector: 'app-combo-box',
  templateUrl: './combo-box.component.html',
  styleUrl: './combo-box.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'closeDropdown()' },
})
export class ComboBoxComponent implements ControlValueAccessor {
  private static nextId = 0;
  readonly listId = 'lorekit-combo-' + ComboBoxComponent.nextId++;
  readonly accentColor = input<string>();
  label = input.required<string>();
  labelColor = input<string | null>(null);
  items = input<readonly any[]>();
  private readonly options = contentChildren(ComboOptionDirective);
  readonly selectionChange = output<any>();
  readonly disabled = signal(false);
  readonly hasNone = computed(() => this.items() !== undefined);
  readonly offset = computed(() => this.hasNone() ? 1 : 0);
  private readonly choices = computed(() => this.items() ??
    this.options().map(option => ({ value: option.value(), label: option.label() })));
  private onChange: (value: any) => void = () => {};
  onTouched: () => void = () => {};

  writeValue(value: any): void { this.comboValue.set(value); }
  registerOnChange(fn: (value: any) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
    if (disabled) this.closeDropdown();
  }

  private valueFor(item: any): any {
    if (!this.isObject(item)) return item;
    return this.hasNone() ? item[this.compareProp()] : item.value;
  }
  compareProp = input<string>('');
  displayProp = input<string>('');
  comboValue = model<any>('');
  placeholder = input<string>('Selecione...');
  size = input<string>('base');
  clearable = input<boolean>(false);
  hideLabel = input(false);
  translucent = input(false);

  @ViewChild('searchInput') searchInput!: ElementRef<HTMLInputElement>;
  @ViewChild('container') container!: ElementRef<HTMLElement>;

  // Render above cards and outside ancestor overflow/stacking contexts.
  readonly dropdownPositions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  ];

  constructor() {
    // Native scrolling containers are not necessarily registered with CDK.
    const doc = inject(DOCUMENT);
    effect(cleanup => {
      if (!this.isOpen()) return;
      const closeOnAncestorScroll = (event: Event) => {
        const target = event.target as Node | null;
        if (target?.contains(this.container.nativeElement)) this.closeDropdown();
      };
      doc.addEventListener('scroll', closeOnAncestorScroll, true);
      cleanup(() => doc.removeEventListener('scroll', closeOnAncestorScroll, true));
    });
  }

  isOpen = signal(false);
  searchTerm = signal('');
  focusedIndex = signal(-1);

  filteredItems = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    if (!term) return this.choices();
    return this.choices().filter(item => {
      const display = this.getDisplay(item).toLowerCase();
      return display.includes(term);
    });
  });

  displaySelected = computed(() => {
    const val = this.comboValue();
    if (this.hasNone() && (val === null || val === '' || val === undefined)) return '';
    const found = this.choices().find(item => this.valueFor(item) === val);
    return found === undefined ? String(val ?? '') : this.getDisplay(found);
  });

  onOutsideClick(event: MouseEvent) {
    if (this.container && !this.container.nativeElement.contains(event.target as Node)) {
      this.closeDropdown();
    }
  }

  toggleDropdown() {
    this.isOpen() ? this.closeDropdown() : this.openDropdown();
  }

  openDropdown() {
    if (this.disabled() || this.isOpen()) return;
    this.isOpen.set(true);
    this.searchTerm.set('');
    this.focusedIndex.set(-1);
    if (this.searchInput) this.searchInput.nativeElement.focus();
  }

  closeDropdown() {
    this.isOpen.set(false);
    this.searchTerm.set('');
    this.focusedIndex.set(-1);
  }

  onSearchChange(term: string) {
    if (this.disabled()) return;
    this.searchTerm.set(term);
    this.focusedIndex.set(-1);
    this.isOpen.set(true);
    this.menu?.nativeElement.scrollTo(0, 0);
  }

  selectItem(item: any) {
    if (this.disabled()) return;
    const value = this.valueFor(item);
    this.comboValue.set(value);
    this.onChange(value);
    this.selectionChange.emit(value);
    this.onTouched();
    this.closeDropdown();
  }

  clearSelection(event: MouseEvent) {
    event.stopPropagation();
    this.selectItem(null);
  }

  isSelected(item: any): boolean {
    return this.valueFor(item) === this.comboValue();
  }

  moveFocus(direction: number) {
    this.openDropdown();
    const max = this.filteredItems().length + this.offset() - 1;
    this.focusedIndex.set(Math.min(max, Math.max(0, this.focusedIndex() + direction)));
    const index = this.focusedIndex();
    requestAnimationFrame(() => this.menu?.nativeElement.children[index]?.scrollIntoView({ block: 'nearest' }));
  }

  @ViewChild('menu') menu?: ElementRef<HTMLElement>;

  selectFocused() {
    const index = this.focusedIndex();
    if (index < 0 || index >= this.filteredItems().length + this.offset()) return;
    if (this.hasNone() && index === 0) this.selectItem(null);
    else this.selectItem(this.filteredItems()[index - this.offset()]);
  }

  getDisplay(item: any): string {
    if (this.isObject(item)) return String(this.hasNone() ? item[this.displayProp()] ?? '' : item.label);
    return String(item);
  }

  isObject(item: any): boolean {
    return typeof item === 'object' && item !== null;
  }
}
