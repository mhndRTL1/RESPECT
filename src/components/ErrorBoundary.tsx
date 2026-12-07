import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = `تعذر إتمام العملية (${parsed.operationType || 'data'}): ${parsed.error}`;
        }
      } catch {
        // نص خطأ عادي
      }

      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center p-6 rf-royal-bg text-white"
        >
          <div className="max-w-md w-full rounded-3xl border border-white/15 bg-white/10 rf-glass p-7 text-center space-y-4">
            <h2 className="font-display-rf text-xl font-bold">حدث خطأ غير متوقع</h2>
            <p className="text-sm text-purple-200/85 break-words">{friendly}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl bg-[#6C2BD9] hover:bg-[#7D3CE8] text-white text-sm font-medium transition-colors"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
