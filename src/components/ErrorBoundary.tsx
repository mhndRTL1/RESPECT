import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

function getSavedLang(): 'ar' | 'en' {
  try {
    const raw = localStorage.getItem('rf_settings');
    if (raw) {
      const parsed = JSON.parse(raw) as { language?: string };
      if (parsed.language === 'en') return 'en';
    }
  } catch {
    // ignore storage errors
  }
  return 'ar';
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
      const lang = getSavedLang();
      const isAr = lang === 'ar';
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendly = isAr
            ? `تعذر إتمام العملية (${parsed.operationType || 'data'}): ${parsed.error}`
            : `Operation failed (${parsed.operationType || 'data'}): ${parsed.error}`;
        }
      } catch {
        // نص خطأ عادي
      }

      return (
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          className="min-h-screen flex items-center justify-center p-6 rf-royal-bg text-white"
        >
          <div className="max-w-md w-full rounded-3xl border border-white/15 bg-white/10 rf-glass p-7 text-center space-y-4">
            <h2 className="font-display-rf text-xl font-bold">
              {isAr ? 'حدث خطأ غير متوقع' : 'Unexpected Error'}
            </h2>
            <p className="text-sm text-purple-200/85 break-words">{friendly}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-medium transition-colors"
              >
                {isAr ? 'إعادة المحاولة' : 'Try Again'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 rounded-xl bg-[#6C2BD9] hover:bg-[#7D3CE8] text-white text-sm font-medium transition-colors"
              >
                {isAr ? 'إعادة تحميل التطبيق' : 'Reload App'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
