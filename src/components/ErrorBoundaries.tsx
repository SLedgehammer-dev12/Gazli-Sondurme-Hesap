import { Component, type ReactNode } from 'react';

/** 3D modülü çökerse tüm sayfa beyaz ekrana düşmesin diye hata sınırı. */
export class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(err: unknown) {
    console.error('3D sahne hatası:', err);
  }
  override render() {
    if (this.state.failed) {
      return (
        <div className="scenefallback">
          3D önizleme yüklenemedi (ekran kartı/sürücü sorunu olabilir). Hesap sonuçları yukarıda çalışmaya devam eder.{' '}
          <button className="ghost small" onClick={() => this.setState({ failed: false })}>
            Tekrar dene
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/** Beklenmeyen render hatasında tüm sayfa beyaz ekrana düşmesin. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(err: unknown) {
    console.error('Uygulama hatası:', err);
  }
  override render() {
    if (this.state.failed) {
      return (
        <div className="page">
          <div className="scenefallback">
            Beklenmeyen bir hata oluştu. Girdilerinizi kontrol edip sayfayı yenileyin.
            <button className="ghost small" onClick={() => this.setState({ failed: false })}>
              Tekrar dene
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
