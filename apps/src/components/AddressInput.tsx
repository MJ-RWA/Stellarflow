import { ClipboardPaste } from 'lucide-react';
import toast from 'react-hot-toast';

interface Props {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  error?: string;
}

export default function AddressInput({ value, onChange, placeholder = 'G...', error }: Props) {
  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      const trimmed = text.trim();
      if (trimmed.startsWith('G') && trimmed.length === 56) {
        onChange(trimmed);
        toast.success('Address pasted');
      } else {
        toast.error('Clipboard does not contain a valid Stellar address');
      }
    } catch {
      toast.error('Clipboard access denied — paste manually');
    }
  }

  return (
    <div>
      <div className="relative">
        <input
          className={`input-field font-mono text-sm pr-12 ${error ? 'border-red-500' : ''}`}
          placeholder={placeholder}
          value={value}
          onChange={e => onChange(e.target.value)}
        />
        <button
          type="button"
          onClick={handlePaste}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-stellar-600 hover:text-stellar-400 transition-colors"
          title="Paste from clipboard"
        >
          <ClipboardPaste size={16} />
        </button>
      </div>
      {error && <p className="text-red-400 text-xs mt-1 font-body">{error}</p>}
    </div>
  );
}