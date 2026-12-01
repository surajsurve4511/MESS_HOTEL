/** Context reads verify an existing session; they are not credential attempts. */
export function isIdentityContextRead(req) {
    return req.method === 'GET' && ['/me', '/business-setup'].includes(req.path);
}
