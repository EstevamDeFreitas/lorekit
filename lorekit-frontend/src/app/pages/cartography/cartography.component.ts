import { ChangeDetectionStrategy, Component, OnDestroy, signal } from '@angular/core';
import { ButtonComponent } from '../../components/button/button.component';

declare global {
  interface Window {
    cartography?: { setVisible(visible: boolean): Promise<boolean> };
  }
}

@Component({
  imports: [ButtonComponent],
  templateUrl: './cartography.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartographyComponent implements OnDestroy {
  readonly failed = signal(false);

  constructor() {
    void this.open();
  }

  private async open(): Promise<void> {
    try {
      this.failed.set(!await window.cartography?.setVisible(true));
    } catch {
      this.failed.set(true);
    }
  }

  ngOnDestroy(): void {
    void window.cartography?.setVisible(false);
  }
}
