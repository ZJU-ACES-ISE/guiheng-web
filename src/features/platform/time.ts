import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
dayjs.extend(utc);
dayjs.extend(timezone);
export const userTimezone =
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const formatTime = (
  value: string | undefined,
  format = "MM/DD HH:mm",
) => (value ? dayjs.utc(value).tz(userTimezone).format(format) : "—");
export const toUTC = (value: string) => dayjs(value).utc().toISOString();
