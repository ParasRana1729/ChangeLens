export interface ActionButtonProps {
  label: string;
  action: 'copy' | 'filter';
  disabled?: boolean;
}

export function renderActionButton(props: ActionButtonProps): string {
  const disabledAttr = props.disabled ? ' disabled aria-disabled="true"' : '';
  return `<button type="button" data-action="${props.action}" aria-label="${props.label}"${disabledAttr}>${props.label}</button>`;
}
