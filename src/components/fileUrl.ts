/** Address of a file of public/, wherever the app is served from. */
export const fileUrl = (src: string) => `${import.meta.env.BASE_URL}${src.replace(/^\//, '')}`;
