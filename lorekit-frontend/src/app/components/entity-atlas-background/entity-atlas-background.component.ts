import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, signal } from '@angular/core';

const BAND_HEIGHT = 600;

// Stable across sessions and independent of the entity's display name.
function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (const character of seed) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  }
  return hash >>> 0;
}

@Component({
  selector: 'app-entity-atlas-background',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.--atlas-color]': 'color() || "var(--action-primary-bg)"' },
  template: `
    @for (band of bands(); track band) {
      <div class="atlas-band" [style.top.px]="band" [style.height.px]="bandHeight">
        @for (shape of shapes(); track $index) {
          <span
            [class.atlas-triangle]="!shape.large"
            [style.left.%]="shape.x"
            [style.top.px]="shape.y"
            [style.width]="shape.width"
            [style.height.px]="shape.height"
            [style.rotate.deg]="shape.angle">
          </span>
        }
      </div>
    }
  `,
  styleUrl: './entity-atlas-background.component.css',
})
export class EntityAtlasBackgroundComponent {
  readonly seed = input.required<string>();
  readonly color = input<string>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly bandCount = signal(1);
  protected readonly bandHeight = BAND_HEIGHT;
  protected readonly bands = computed(() =>
    Array.from({ length: this.bandCount() }, (_, index) => index * BAND_HEIGHT)
  );

  constructor() {
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        this.bandCount.set(Math.max(1, Math.ceil(entry.contentRect.height / BAND_HEIGHT)));
      });
      observer.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected readonly shapes = computed(() => {
    const seed = hashSeed(this.seed());
    let state = seed;
    const jitter = (range: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state / 4294967296 - .5) * range;
    };

    const largeCount = 2 + (seed % 2);
    const anchors = [
      { x: -9, y: -65 }, { x: 60, y: 230 }, { x: 24, y: 320 },
      { x: 48, y: 48 }, { x: 15, y: 270 }, { x: 76, y: 110 }, { x: 43, y: 490 },
    ];
    const positions = [...anchors.slice(0, largeCount), ...anchors.slice(3, 6 + (seed % 2))];
    return positions.map((anchor, index) => {
      const large = index < largeCount;
      return {
        large,
        x: anchor.x + jitter(12),
        y: anchor.y + jitter(75),
        angle: (index % 2 === 0 ? -22 : 23) + jitter(21),
        width: `min(${(large ? 48 : 19) + jitter(8)}%, ${large ? 640 : 240}px)`,
        height: (large ? 270 : 105) + jitter(45),
      };
    });
  });
}
