// DCOS Design System Select, for native <select> elements: 34px control, 3px
// radius, line-strong edge, signal focus ring, sunken when disabled. Use this
// instead of a local class string so every native dropdown matches Input.
export const nativeSelectClass =
  "h-[34px] w-full cursor-pointer rounded-md border border-input bg-card px-2.5 text-sm text-foreground outline-none transition-[border-color,box-shadow] duration-[90ms] focus:border-ring focus:shadow-ds-focus disabled:cursor-not-allowed disabled:bg-action-disabled-bg disabled:text-action-disabled-text";
