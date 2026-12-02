import { render, screen, within } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { colors } from '@/shared/config/tokens';
import { PHONE_MAX_WIDTH } from '@/shared/lib/screen-width';
import { PhoneColumn } from '@/shared/ui';

import { PhoneColumn as NativeColumn } from './phone-column';
import { PhoneColumn as WebColumn } from './phone-column.web';

describe('PhoneColumn', () => {
  it('웹은 연회색 바깥 가운데에 최대 폰 폭 열을 두고 그 안에 그린다', async () => {
    await render(
      <WebColumn>
        <Text>화면</Text>
      </WebColumn>,
    );
    const column = screen.getByTestId('phone-column');
    expect(StyleSheet.flatten(column.props.style)).toMatchObject({
      flex: 1,
      width: '100%',
      maxWidth: PHONE_MAX_WIDTH,
      backgroundColor: colors.bg,
      overflow: 'hidden',
    });
    expect(StyleSheet.flatten(column.parent?.props.style)).toMatchObject({
      flex: 1,
      height: '100%',
      alignItems: 'center',
      backgroundColor: colors.grayBg,
    });
    expect(within(column).getByText('화면')).toBeTruthy();
  });

  // 반증: 네이티브 트리는 감싸기 전과 같다(호스트 View를 더하지 않는다)
  it('네이티브는 감싸는 View 없이 children을 그대로 그린다', async () => {
    const wrapped = await render(
      <NativeColumn>
        <Text>화면</Text>
      </NativeColumn>,
    );
    expect(screen.queryByTestId('phone-column')).toBeNull();
    const tree = wrapped.toJSON();
    await wrapped.unmount();
    const bare = await render(<Text>화면</Text>);
    expect(tree).toEqual(bare.toJSON());
  });

  it('공용 진입점(@/shared/ui)은 네이티브에서 네이티브 구현을 준다', () => {
    expect(PhoneColumn).toBe(NativeColumn);
  });
});
