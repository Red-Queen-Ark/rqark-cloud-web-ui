interface TAuth {
  accessToken?: string;
  refreshToken?: string;
  user?: import('@/api').ApiUserDto;

  initialized: boolean;
}
