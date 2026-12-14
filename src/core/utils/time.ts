const pad = (value: number): string => String(value).padStart(2, '0');

function localDate(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function localClock(date: Date): string {
	return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function localTimestamp(date: Date = new Date()): string {
	const offsetMinutes = -date.getTimezoneOffset();
	const sign = offsetMinutes >= 0 ? '+' : '-';
	const absOffset = Math.abs(offsetMinutes);
	const offset = `${pad(Math.floor(absOffset / 60))}:${pad(absOffset % 60)}`;
	return `${localDate(date)}T${localClock(date)}${sign}${offset}`;
}

export function instanceIdFromDate(date: Date = new Date()): string {
	const clock = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
	return `${localDate(date)}_${clock}`;
}
