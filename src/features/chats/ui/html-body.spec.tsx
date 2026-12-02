import { RenderHTMLSource } from '@native-html/render';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { HtmlBody, HtmlProvider } from './html-body';

describe('HtmlBody', () => {
  it('허용 태그만 그리고 링크는 바깥 브라우저로 연다', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(
      <HtmlProvider>
        <HtmlBody html='<p>안내 <a href="https://caquick.com/faq" onclick="x()">자세히</a></p><script>alert(1)</script>' />
      </HtmlProvider>,
    );
    expect(screen.queryByText(/alert/)).toBeNull();
    await fireEvent.press(screen.getByRole('link'));
    expect(open).toHaveBeenCalledWith('https://caquick.com/faq');
    open.mockRestore();
  });

  it('링크를 열지 못해도(연결 앱 없음) 오류를 밖으로 던지지 않는다', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no handler'));
    await render(
      <HtmlProvider>
        <HtmlBody html='<a href="https://caquick.com/faq">자세히</a>' />
      </HtmlProvider>,
    );
    await fireEvent.press(screen.getByRole('link'));
    expect(open).toHaveBeenCalledWith('https://caquick.com/faq');
    await expect(open.mock.results[0]!.value).rejects.toThrow('no handler');
    open.mockRestore();
  });

  // 반증: 본문 sanitize를 건너뛴 링크가 와도 http(s)가 아니면 열지 않는다
  it('공용 설정은 http(s)가 아닌 링크를 열지 않는다', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(
      <HtmlProvider>
        <RenderHTMLSource
          source={{ html: '<a href="javascript:alert(1)">위험</a>' }}
          contentWidth={300}
        />
      </HtmlProvider>,
    );
    await fireEvent.press(screen.getByRole('link'));
    expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
