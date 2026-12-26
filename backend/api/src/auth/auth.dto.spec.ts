import { validate } from 'class-validator';
import { RegisterDto } from './auth.dto';

describe('RegisterDto validation', () => {
  it('requires valid email, name and a strong 12-character password', async () => {
    const dto = Object.assign(new RegisterDto(), {
      email: 'not-an-email', fullName: 'A', password: 'short',
    });

    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(expect.arrayContaining(['email', 'fullName', 'password']));
  });

  it('accepts a citizen registration with valid account fields', async () => {
    const dto = Object.assign(new RegisterDto(), {
      email: 'citizen@example.test', fullName: 'Citizen Example', password: 'LongSecure!Password123',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });
});
