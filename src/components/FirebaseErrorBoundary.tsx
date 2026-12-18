import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = error.message;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed && parsed.error) {
        readable = `เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล (${parsed.operationType ?? 'read'}): ${parsed.error}`;
      }
    } catch {
      // Non-JSON runtime error
    }
    return {
      hasError: true,
      message: readable || 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    };
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-[#090b10] p-6 text-amber-100">
          <div className="knight-panel max-w-md rounded-2xl p-6 text-center">
            <h1 className="font-display text-xl font-bold text-amber-200">
              ไม่สามารถเตรียมระบบได้ชั่วคราว
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-amber-100/80">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="knight-btn mt-5 inline-flex items-center justify-center rounded-xl border border-amber-300/70 bg-gradient-to-b from-amber-500/80 to-amber-700/80 px-5 py-2.5 text-sm font-bold text-stone-950 whitespace-nowrap"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
