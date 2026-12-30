// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MahjongTile } from '../../src/components/tiles/MahjongTile';
import { TileCatalog } from '../../src/components/tiles/TileCatalog';
import { ALL_TILE_TYPES, formatTile, parseTiles } from '../../src/engine/tiles';

afterEach(cleanup);
const tile = (text: string) => parseTiles(text)[0];

describe('MahjongTile', () => {
  it('34種すべてを外部参照なしの異なるSVGで描画する', () => {
    const drawings = ALL_TILE_TYPES.map((type) => {
      const { container, unmount } = render(<MahjongTile type={type} />);
      const el = screen.getByRole('img', { name: formatTile(type).name });
      expect(el.getAttribute('data-tile')).toBe(formatTile(type).short);
      expect(container.querySelector('image, img, use, [href], [id]')).toBeNull();
      expect(container.innerHTML).not.toMatch(/url\(|https?:|NaN|undefined/);
      const html = container.querySelector('svg')!.innerHTML;
      unmount();
      return html;
    });
    expect(new Set(drawings).size).toBe(34);
  });

  it('筒子の丸は数字と同じ個数ある', () => {
    for (let n = 2; n <= 9; n++) {
      const { container, unmount } = render(<MahjongTile type={tile(`${n}p`)} />);
      // 1個の丸 = 塗り + 内側の輪
      expect(container.querySelectorAll('circle')).toHaveLength(n * 2);
      unmount();
    }
  });

  it('索子の竹は数字と同じ本数ある', () => {
    for (let n = 2; n <= 9; n++) {
      const { container, unmount } = render(<MahjongTile type={tile(`${n}s`)} />);
      expect(container.querySelectorAll('g[transform*="rotate"]')).toHaveLength(n);
      unmount();
    }
  });

  it('onClick があるときだけ button になり、選択を aria-pressed で伝える', () => {
    const onClick = vi.fn();
    const { rerender } = render(<MahjongTile type={tile('1m')} selected onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: '一萬', pressed: true }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<MahjongTile type={tile('1m')} selected={false} disabled onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: '一萬', pressed: false }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<MahjongTile type={tile('1m')} selected />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('img', { name: '一萬、選択中' })).toBeTruthy();
  });

  it('有効牌・危険牌をラベルで伝える', () => {
    render(<MahjongTile type={tile('7z')} highlighted danger />);
    expect(screen.getByRole('img', { name: '中、有効牌、危険牌' })).toBeTruthy();
  });

  it('裏向きでは DOM から牌種が分からない', () => {
    const html = ALL_TILE_TYPES.map((type) => {
      const { container, unmount } = render(<MahjongTile type={type} faceDown showBadge highlighted danger />);
      expect(screen.getByRole('img', { name: '裏向きの牌' }).hasAttribute('data-tile')).toBe(false);
      const result = container.innerHTML;
      unmount();
      return result;
    });
    expect(new Set(html).size).toBe(1);
  });

  it('横向きは回転後の寸法で領域を取り、fluid は親の幅に従う', () => {
    const { container, rerender } = render(<MahjongTile type={0} size="lg" rotated testId="t" />);
    expect(screen.getByTestId('t').style.width).toBe('80px');
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 80 60');
    rerender(<MahjongTile type={0} fluid testId="t" />);
    expect(screen.getByTestId('t').style.width).toBe('100%');
  });

  it('バッジは数牌なら数字、字牌なら読みを図柄の外に出す', () => {
    const { container, rerender } = render(<MahjongTile type={tile('3p')} showBadge />);
    expect(container.textContent).toBe('3');
    expect(container.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 60 102');
    rerender(<MahjongTile type={tile('5z')} showBadge />);
    expect(container.textContent).toBe('はく');
  });
});

describe('TileCatalog', () => {
  it('34種を一覧し、選択と表示の切り替えができる', () => {
    render(<TileCatalog />);
    const all = within(screen.getByTestId('catalog-all'));
    expect(all.getAllByRole('button')).toHaveLength(34);

    fireEvent.click(all.getByRole('button', { name: '東' }));
    expect(all.getByRole('button', { name: '東', pressed: true })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '危険' }));
    expect(all.getAllByRole('button', { name: /危険牌/ })).toHaveLength(34);

    fireEvent.click(screen.getByRole('button', { name: '裏向き' }));
    expect(all.getAllByRole('button', { name: '裏向きの牌' })).toHaveLength(34);
  });

  it('onBack があるときだけ「もどる」を出す', () => {
    const onBack = vi.fn();
    const { rerender } = render(<TileCatalog />);
    expect(screen.queryByRole('button', { name: /もどる/ })).toBeNull();
    rerender(<TileCatalog onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: /もどる/ }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
