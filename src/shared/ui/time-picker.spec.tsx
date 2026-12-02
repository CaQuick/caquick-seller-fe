import { fireEvent, render, screen } from '@testing-library/react-native';

import { dateToHm, hmToDate } from './time-picker';
import { snapHm, TimePickerModal } from './time-picker.web';

describe('hmToDate·dateToHm', () => {
  it.each(['00:00', '09:05', '23:30'])('%s 왕복', (hm) => {
    expect(dateToHm(hmToDate(hm))).toBe(hm);
  });
});

describe('웹 시간 선택', () => {
  it.each([
    ['09:05', 10, '09:00'],
    ['09:10', 10, '09:10'],
    ['23:59', 10, '23:50'],
    ['10:29', 30, '10:00'],
    ['10:30', 30, '10:30'],
    ['07:07', 1, '07:07'],
    ['07:07:45', 5, '07:05'],
    ['00:00', 15, '00:00'],
  ])('입력 %s를 %i분 단위로 내리면 %s', (raw, interval, expected) => {
    expect(snapHm(raw, interval)).toBe(expected);
  });

  it.each(['', '7:05', '24:00', '12:60', 'ab:cd'])('반증: "%s"는 시각이 아니다', (raw) => {
    expect(snapHm(raw)).toBeNull();
  });

  const onDone = jest.fn();
  afterEach(() => onDone.mockClear());
  const input = () => screen.container.queryAll((n) => n.type === 'input')[0]!;
  const open = () =>
    render(
      <TimePickerModal value="19:00" title="월 종료 시각" minuteInterval={10} onDone={onDone} />,
    );

  it('브라우저 시간 입력이 현재 값·분 단위 step으로 열린다', async () => {
    await open();
    expect(screen.getByRole('header', { name: '월 종료 시각' })).toBeTruthy();
    expect(input().props).toMatchObject({
      type: 'time',
      value: '19:00',
      step: 600,
      'aria-label': '월 종료 시각',
    });
  });

  it('고른 값은 완료를 눌러야 반영하고, 분 단위 배수로 내린다', async () => {
    await open();
    await fireEvent(input(), 'change', { target: { value: '20:37' } });
    expect(input().props.value).toBe('20:37');
    expect(onDone).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(onDone).toHaveBeenCalledWith('20:30');
  });

  it('반증: 바깥을 누르면 고른 값을 버리고 취소한다', async () => {
    await open();
    await fireEvent(input(), 'change', { target: { value: '08:00' } });
    await fireEvent.press(screen.getByLabelText('닫기'));
    expect(onDone).toHaveBeenCalledWith(null);
  });

  it('반증: 입력을 지우면 완료가 꺼진다', async () => {
    await open();
    await fireEvent(input(), 'change', { target: { value: '' } });
    const done = screen.getByRole('button', { name: '완료' });
    expect(done).toBeDisabled();
    await fireEvent.press(done);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('분 단위가 없으면 1분 단위(step 60)다', async () => {
    await render(<TimePickerModal value="09:00" title="시작" onDone={onDone} />);
    await fireEvent(input(), 'change', { target: { value: '09:07' } });
    expect(input().props.step).toBe(60);
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(onDone).toHaveBeenCalledWith('09:07');
  });
});
