export type Field = {
  id: string;
  label: string;
  optional?: boolean;
  placeholder?: string;
  secret: boolean;
  value?: string;
};

export const keyField: Field = { id: 'apiKey', label: 'API key', secret: true };

export function addressField(placeholder: string): Field {
  return { id: 'address', label: 'Address', placeholder, secret: false };
}
