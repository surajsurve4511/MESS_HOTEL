export interface BusinessAccessView { code: string; title: string; message: string; operational: boolean; setup: boolean }
export function businessAccessView(status: unknown): BusinessAccessView;
