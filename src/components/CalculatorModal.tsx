import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Calculator, X, Delete, Check } from 'lucide-react';

interface CalculatorModalProps {
  isOpen: boolean;
  title?: string;
  initialValue?: number;
  onApply: (value: number) => void;
  onClose: () => void;
}

/**
 * Bộ tính toán biểu thức số học an toàn (không dùng eval/Function),
 * tuân thủ đúng thứ tự ưu tiên phép tính nhân/chia trước, cộng/trừ sau.
 */
function evaluateArithmetic(rawExpr: string): { value: number | null; error?: string } {
  const cleaned = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!cleaned) return { value: null };

  // Cho phép số, dấu thập phân, toán tử cơ bản và dấu ngoặc
  if (!/^[0-9+\-*/.()]+$/.test(cleaned)) {
    return { value: null, error: 'Biểu thức không hợp lệ' };
  }

  let trimmed = cleaned;
  // Tự động bỏ toán tử treo ở cuối khi xem trước kết quả
  while (trimmed.length > 0 && /[+\-*/.]$/.test(trimmed)) {
    trimmed = trimmed.slice(0, -1);
  }
  if (!trimmed) return { value: null };

  let pos = 0;

  const parseExpression = (): number => {
    let result = parseTerm();
    while (pos < trimmed.length && (trimmed[pos] === '+' || trimmed[pos] === '-')) {
      const op = trimmed[pos++];
      const right = parseTerm();
      result = op === '+' ? result + right : result - right;
    }
    return result;
  };

  const parseTerm = (): number => {
    let result = parseFactor();
    while (pos < trimmed.length && (trimmed[pos] === '*' || trimmed[pos] === '/')) {
      const op = trimmed[pos++];
      const right = parseFactor();
      if (op === '/') {
        if (right === 0) {
          throw new Error('Không thể chia cho 0');
        }
        result = result / right;
      } else {
        result = result * right;
      }
    }
    return result;
  };

  const parseFactor = (): number => {
    if (pos >= trimmed.length) {
      throw new Error('Biểu thức chưa hoàn chỉnh');
    }

    if (trimmed[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (trimmed[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (trimmed[pos] === '(') {
      pos++;
      const value = parseExpression();
      if (trimmed[pos] !== ')') {
        throw new Error('Thiếu dấu ngoặc đóng');
      }
      pos++;
      return value;
    }

    const start = pos;
    let hasDot = false;
    while (pos < trimmed.length && (/[0-9]/.test(trimmed[pos]) || trimmed[pos] === '.')) {
      if (trimmed[pos] === '.') {
        if (hasDot) throw new Error('Số thập phân không hợp lệ');
        hasDot = true;
      }
      pos++;
    }

    if (start === pos) {
      throw new Error('Biểu thức không hợp lệ');
    }
    const num = Number(trimmed.slice(start, pos));
    if (!Number.isFinite(num)) {
      throw new Error('Giá trị vượt quá giới hạn');
    }
    return num;
  };

  try {
    const value = parseExpression();
    if (pos !== trimmed.length || !Number.isFinite(value)) {
      return { value: null, error: 'Biểu thức không hợp lệ' };
    }
    return { value };
  } catch (err: any) {
    return { value: null, error: err?.message || 'Lỗi tính toán' };
  }
}

export const CalculatorModal: React.FC<CalculatorModalProps> = ({
  isOpen,
  title = 'Máy Tính Nhanh',
  initialValue,
  onApply,
  onClose,
}) => {
  const [expression, setExpression] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [justEvaluated, setJustEvaluated] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof initialValue === 'number' && initialValue > 0 && Number.isFinite(initialValue)) {
      setExpression(String(Math.round(initialValue)));
    } else {
      setExpression('');
    }
    setErrorMsg('');
    setJustEvaluated(false);
  }, [isOpen, initialValue]);

  const preview = useMemo(() => evaluateArithmetic(expression), [expression]);

  const appendToken = useCallback((token: string) => {
    setErrorMsg('');
    const isOperator = ['+', '-', '*', '/'].includes(token);

    setExpression((prev) => {
      // Sau khi bấm =, nếu gõ số thì bắt đầu phép tính mới; nếu gõ toán tử thì tính tiếp từ kết quả
      if (justEvaluated && !isOperator) {
        setJustEvaluated(false);
        return token === '.' ? '0.' : token;
      }
      setJustEvaluated(false);

      if (isOperator) {
        if (!prev) {
          return token === '-' ? '-' : '';
        }
        if (/[+\-*/]$/.test(prev)) {
          return prev.slice(0, -1) + token;
        }
        return prev + token;
      }

      if (token === '.') {
        const lastNumberMatch = prev.match(/([0-9.]+)$/);
        if (lastNumberMatch && lastNumberMatch[1].includes('.')) {
          return prev;
        }
        if (!prev || /[+\-*/(]$/.test(prev)) {
          return prev + '0.';
        }
        return prev + '.';
      }

      if (token === '000') {
        if (!prev || /[+\-*/(]$/.test(prev)) {
          return prev;
        }
        return prev + '000';
      }

      // Chặn nhập thừa số 0 ở đầu một số nguyên (VD: 007 -> 7)
      if (/^[0-9]$/.test(token)) {
        const match = prev.match(/(^|[+\-*/(])0$/);
        if (match) {
          return prev.slice(0, -1) + token;
        }
      }

      return prev + token;
    });
  }, [justEvaluated]);

  const handleClear = useCallback(() => {
    setExpression('');
    setErrorMsg('');
    setJustEvaluated(false);
  }, []);

  const handleBackspace = useCallback(() => {
    setErrorMsg('');
    setJustEvaluated(false);
    setExpression((prev) => prev.slice(0, -1));
  }, []);

  const handleEquals = useCallback(() => {
    if (!expression.trim()) return;
    const res = evaluateArithmetic(expression);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    if (res.value !== null) {
      const rounded = Math.round(res.value * 100) / 100;
      setExpression(String(rounded));
      setErrorMsg('');
      setJustEvaluated(true);
    }
  }, [expression]);

  const handleApply = useCallback(() => {
    if (!expression.trim()) {
      onApply(0);
      onClose();
      return;
    }
    const res = evaluateArithmetic(expression);
    if (res.error) {
      setErrorMsg(res.error);
      return;
    }
    if (res.value === null) {
      onApply(0);
      onClose();
      return;
    }
    if (res.value < 0) {
      setErrorMsg('Số tiền quỹ đầu kỳ không được âm');
      return;
    }
    const finalValue = Math.round(res.value);
    onApply(finalValue);
    onClose();
  }, [expression, onApply, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (justEvaluated || !/[+\-*/]/.test(expression)) {
          handleApply();
        } else {
          handleEquals();
        }
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      if (e.key === 'c' || e.key === 'C' || e.key === 'Delete') {
        e.preventDefault();
        handleClear();
        return;
      }
      if (['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '+', '-', '*', '/'].includes(e.key)) {
        e.preventDefault();
        appendToken(e.key);
      } else if (e.key === '=') {
        e.preventDefault();
        handleEquals();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, justEvaluated, expression, appendToken, handleBackspace, handleClear, handleEquals, handleApply, onClose]);

  if (!isOpen) return null;

  const displayExpression = expression
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/-/g, ' − ');

  const buttons: Array<{
    label: string;
    onClick: () => void;
    className: string;
    span?: string;
    icon?: React.ReactNode;
  }> = [
    { label: 'C', onClick: handleClear, className: 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 font-bold' },
    { label: '⌫', onClick: handleBackspace, className: 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200', icon: <Delete className="w-4 h-4 mx-auto" /> },
    { label: '÷', onClick: () => appendToken('/'), className: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 text-base font-bold' },
    { label: '×', onClick: () => appendToken('*'), className: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 text-base font-bold' },

    { label: '7', onClick: () => appendToken('7'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '8', onClick: () => appendToken('8'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '9', onClick: () => appendToken('9'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '−', onClick: () => appendToken('-'), className: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 text-base font-bold' },

    { label: '4', onClick: () => appendToken('4'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '5', onClick: () => appendToken('5'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '6', onClick: () => appendToken('6'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '+', onClick: () => appendToken('+'), className: 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200 text-base font-bold' },

    { label: '1', onClick: () => appendToken('1'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '2', onClick: () => appendToken('2'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '3', onClick: () => appendToken('3'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '=', onClick: handleEquals, className: 'bg-slate-800 hover:bg-slate-900 text-white border-slate-900 text-base font-bold row-span-2 h-full' },

    { label: '0', onClick: () => appendToken('0'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
    { label: '000', onClick: () => appendToken('000'), className: 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 font-bold text-xs' },
    { label: '.', onClick: () => appendToken('.'), className: 'bg-white hover:bg-slate-50 text-slate-900 border-slate-200 font-bold' },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 bg-slate-900/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-[320px] shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-slate-800 text-white px-4 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <Calculator className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-xs font-bold truncate">{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white rounded p-0.5 cursor-pointer"
            title="Đóng máy tính (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Display */}
        <div className="p-3.5 bg-slate-50 border-b border-slate-200 text-right space-y-1">
          <div className="text-xs font-mono text-slate-500 min-h-[18px] break-all">
            {displayExpression || 'Nhập phép tính...'}
          </div>
          <div className={`text-2xl font-mono font-black tracking-tight break-all ${errorMsg ? 'text-rose-600 text-sm' : 'text-slate-900'}`}>
            {errorMsg
              ? errorMsg
              : preview.value !== null
                ? `${Math.round(preview.value).toLocaleString('vi-VN')} đ`
                : ' '}
          </div>
        </div>

        {/* Keypad */}
        <div className="p-3 grid grid-cols-4 gap-2">
          {buttons.map((btn, idx) => (
            <button
              key={idx}
              type="button"
              onClick={btn.onClick}
              className={`h-11 rounded-xl border text-sm font-mono transition active:scale-95 cursor-pointer flex items-center justify-center shadow-2xs ${btn.className}`}
            >
              {btn.icon || btn.label}
            </button>
          ))}
        </div>

        {/* Apply / Cancel */}
        <div className="px-3 pb-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold text-xs cursor-pointer"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="flex-1 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98]"
          >
            <Check className="w-4 h-4" />
            <span>Nhập vào ô</span>
          </button>
        </div>
      </div>
    </div>
  );
};
