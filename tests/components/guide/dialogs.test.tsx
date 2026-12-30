// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CallWarningModal } from '../../../src/components/guide/CallWarningModal';
import { YakuDrawer } from '../../../src/components/guide/YakuDrawer';
import { adviseCall } from '../../../src/engine/advisor';
import { buildState, callOption } from '../../helpers/state';

afterEach(cleanup);

const state = buildState({ players: { 0: { hand: '119m2378p1467s13z' } }, pending: { tile: '1p', from: 3 } });
const warnings = adviseCall(state, 0, callOption(state, 0, 'chi', '23p'));

describe('CallWarningModal', () => {
  const setup = () => {
    const onPass = vi.fn();
    const onProceed = vi.fn();
    render(<CallWarningModal warnings={warnings} callKind="chi" onPass={onPass} onProceed={onProceed} />);
    return { onPass, onProceed };
  };

  it('警告の内容を示し、パスに初期フォーカスがある', () => {
    expect(warnings).toHaveLength(1);
    setup();
    const dialog = screen.getByTestId('call-warning');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.textContent).toContain(warnings[0].message);
    expect(document.activeElement).toBe(screen.getByTestId('call-warning-pass'));
  });

  it('それぞれのボタンが対応する選択だけを呼ぶ', () => {
    const { onPass, onProceed } = setup();
    fireEvent.click(screen.getByTestId('call-warning-pass'));
    expect([onPass.mock.calls.length, onProceed.mock.calls.length]).toEqual([1, 0]);
    fireEvent.click(screen.getByTestId('call-warning-proceed'));
    expect([onPass.mock.calls.length, onProceed.mock.calls.length]).toEqual([1, 1]);
  });

  it('Escape と背景クリックには反応しない', () => {
    const { onPass, onProceed } = setup();
    const dialog = screen.getByTestId('call-warning');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.mouseDown(dialog.parentElement!);
    fireEvent.click(dialog.parentElement!);
    expect(onPass).not.toHaveBeenCalled();
    expect(onProceed).not.toHaveBeenCalled();
    expect(screen.getByTestId('call-warning')).toBeTruthy();
  });

  it('Tab のフォーカスは中で循環する', () => {
    setup();
    const pass = screen.getByTestId('call-warning-pass');
    const proceed = screen.getByTestId('call-warning-proceed');
    fireEvent.keyDown(pass, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(proceed);
    fireEvent.keyDown(proceed, { key: 'Tab' });
    expect(document.activeElement).toBe(pass);
  });
});

describe('YakuDrawer', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>役</button>
        <YakuDrawer open={open} onClose={() => setOpen(false)} />
      </>
    );
  }
  const open = () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: '役' });
    opener.focus();
    fireEvent.click(opener);
    return opener;
  };

  it('3役を先頭に、基本役と注意点を載せる', () => {
    open();
    const drawer = screen.getByTestId('yaku-drawer');
    const names = within(drawer).getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(names).toEqual([
      'リーチ', 'タンヤオ', '役牌',
      'ツモ', '平和', '一盃口', '七対子', '対々和', '混一色', '清一色', '三色同順', '一気通貫', 'ドラ',
    ]);
    expect(drawer.textContent).toContain('役がないと上がれません');
    expect(drawer.textContent).toContain('ドラは役ではありません');
  });

  it.each([
    ['閉じるボタン', () => fireEvent.click(screen.getByTestId('yaku-drawer-close'))],
    ['Escape', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
    ['背景', () => fireEvent.mouseDown(screen.getByTestId('yaku-drawer').parentElement!)],
  ])('%sで閉じ、フォーカスと背景のスクロールが元に戻る', (_, close) => {
    const opener = open();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(screen.getByTestId('yaku-drawer-close'));
    close();
    expect(screen.queryByTestId('yaku-drawer')).toBeNull();
    expect(document.activeElement).toBe(opener);
    expect(document.body.style.overflow).toBe('');
  });
});
