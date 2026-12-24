/**
 * Every error a client can receive: code -> [HTTP status, message].
 *
 * Clients branch on the code, so never rename one or change its status. The
 * message can be reworded freely; `{name}` is filled in by appError().
 */
export const ERRORS = {
  // Lỗi chung, cũng là mã dự phòng của AppExceptionFilter
  COMMON_VALIDATION: [400, 'Dữ liệu gửi lên không hợp lệ'],
  COMMON_BAD_REQUEST: [400, 'Yêu cầu không hợp lệ'],
  COMMON_NOT_FOUND: [404, 'Không tìm thấy nội dung yêu cầu'],
  COMMON_TOO_MANY_REQUESTS: [
    429,
    'Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.',
  ],
  COMMON_INTERNAL: [500, 'Hệ thống gặp sự cố. Vui lòng thử lại sau.'],
  COMMON_NOT_CONFIGURED: [
    500,
    'Chức năng này chưa sẵn sàng. Vui lòng liên hệ hỗ trợ.',
  ],
  // Đăng nhập, phiên và quyền
  AUTH_REQUIRED: [401, 'Vui lòng đăng nhập để tiếp tục'],
  AUTH_FAVOURITES_REQUIRE_LOGIN: [
    401,
    'Vui lòng đăng nhập để xem địa điểm yêu thích',
  ],
  AUTH_INVALID_CREDENTIALS: [401, 'Email hoặc mật khẩu không chính xác'],
  AUTH_ACCOUNT_BLOCKED: [401, 'Tài khoản đã bị khóa'],
  AUTH_ACCOUNT_INACTIVE: [
    401,
    'Tài khoản không tồn tại hoặc đã ngừng hoạt động',
  ],
  AUTH_EMAIL_NOT_VERIFIED: [401, 'Email chưa được xác thực'],
  AUTH_SESSION_EXPIRED: [
    401,
    'Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.',
  ],
  AUTH_SIGN_IN_FAILED: [401, 'Không thể đăng nhập lúc này. Vui lòng thử lại.'],
  AUTH_FORBIDDEN: [403, 'Bạn không có quyền thực hiện thao tác này'],
  AUTH_WRONG_PLATFORM: [
    403,
    'Phiên đăng nhập không dùng được trên nền tảng này',
  ],
  AUTH_ADMIN_CMS_ONLY: [
    403,
    'Tài khoản Admin chỉ đăng nhập được ở trang quản trị',
  ],
  AUTH_CUSTOMER_NOT_IN_CMS: [
    403,
    'Tài khoản khách hàng không có quyền vào trang quản trị',
  ],
  AUTH_EMAIL_TAKEN: [409, 'Email này đã được sử dụng'],
  AUTH_SIGN_UP_PENDING: [
    409,
    'Email này vừa được dùng để đăng ký với mật khẩu khác. Vui lòng đăng ký lại sau 5 phút. Nếu lần đăng ký trước không phải của bạn, đừng nhập mã OTP đã gửi.',
  ],
  AUTH_RESET_DATA_REQUIRED: [
    400,
    'Vui lòng cung cấp mã đặt lại và mật khẩu mới',
  ],
  AUTH_RESET_ACCOUNT_NOT_FOUND: [
    400,
    'Không tìm thấy tài khoản cần đặt lại mật khẩu',
  ],
  AUTH_PASSWORD_CONFIRM_MISMATCH: [400, 'Mật khẩu xác nhận không khớp'],
  AUTH_ACCOUNT_NOT_FOUND: [400, 'Không tìm thấy tài khoản'],
  AUTH_CURRENT_PASSWORD_WRONG: [400, 'Mật khẩu hiện tại không chính xác'],
  // Mã OTP
  OTP_EMAIL_REQUIRED: [400, 'Vui lòng cung cấp email hợp lệ!'],
  OTP_EMAIL_AND_CODE_REQUIRED: [400, 'Vui lòng cung cấp đầy đủ email và OTP!'],
  OTP_CODE_OR_TOKEN_REQUIRED: [
    400,
    'Vui lòng cung cấp mã OTP hoặc token xác thực!',
  ],
  OTP_ALREADY_USED: [400, 'Mã OTP đã được sử dụng!'],
  OTP_TOO_MANY_ATTEMPTS: [
    400,
    'Bạn đã nhập sai OTP quá nhiều lần. Vui lòng yêu cầu mã mới!',
  ],
  OTP_INVALID: [400, 'Mã OTP không chính xác hoặc đã hết hạn!'],
  OTP_TOKEN_INVALID: [400, 'Token xác thực OTP không hợp lệ hoặc đã hết hạn!'],
  OTP_NOT_FOUND: [
    404,
    'Không tìm thấy OTP hợp lệ cho email này hoặc đã hết hạn!',
  ],
  OTP_TOKEN_NOT_FOUND: [
    404,
    'Không tìm thấy token hợp lệ cho email này hoặc đã hết hạn!',
  ],
  OTP_EMAIL_UNKNOWN: [404, 'Email không tồn tại trong hệ thống.'],
  OTP_TOO_MANY_REQUESTS: [
    429,
    'Bạn đã yêu cầu quá nhiều mã OTP. Vui lòng thử lại sau 1 giờ.',
  ],
  OTP_CREATE_FAILED: [500, 'Không thể tạo mã OTP, vui lòng thử lại sau.'],
  MAIL_SEND_FAILED: [500, 'Không thể gửi email, vui lòng thử lại sau.'],
  // Người dùng và hồ sơ Chủ cơ sở
  USER_NOT_FOUND: [404, 'Không tìm thấy người dùng'],
  USER_PROFILE_NOT_FOUND: [404, 'Không tìm thấy hồ sơ người dùng'],
  USER_NOTHING_TO_UPDATE: [400, 'Không có thông tin nào để cập nhật'],
  USER_CANNOT_CHANGE_SELF: [
    400,
    'Không thể tự khóa hoặc thay đổi trạng thái tài khoản của chính mình',
  ],
  OWNER_ADMIN_CANNOT_APPLY: [
    400,
    'Tài khoản Admin không thể đăng ký làm Chủ cơ sở',
  ],
  OWNER_ADMIN_STATUS_FIXED: [
    400,
    'Không thể đổi trạng thái Chủ cơ sở của tài khoản Admin',
  ],
  OWNER_REJECT_REASON_REQUIRED: [
    400,
    'Vui lòng nhập lý do từ chối hồ sơ Chủ cơ sở',
  ],
  OWNER_ADMIN_ONLY: [403, 'Chỉ Admin mới được quản lý Chủ cơ sở'],
  OWNER_ALREADY_APPROVED: [409, 'Tài khoản đã là Chủ cơ sở'],
  OWNER_APPLICATION_ACTIVE: [
    409,
    'Bạn đã có hồ sơ Chủ cơ sở đang chờ duyệt hoặc đã được duyệt',
  ],
  OWNER_APPLICATION_PENDING: [
    409,
    'Tài khoản đã có hồ sơ đăng ký Chủ cơ sở đang chờ duyệt.',
  ],
  OWNER_NOT_ELIGIBLE: [
    409,
    'Tài khoản đã là Chủ cơ sở hoặc không hợp lệ để đăng ký.',
  ],
  OWNER_APPLICATION_NOT_PENDING: [
    409,
    'Chỉ xử lý được hồ sơ Chủ cơ sở đang chờ duyệt',
  ],
  OWNER_APPLICATION_DECIDED: [409, 'Hồ sơ Chủ cơ sở này đã được xử lý'],
  OWNER_ROLE_REQUIRED: [400, 'Tài khoản này không phải Chủ cơ sở'],
  OWNER_ROLE_REVOKED: [403, 'Tài khoản không còn là Chủ cơ sở'],
  OWNER_REVOKE_BLOCKED: [409, 'Chưa thể gỡ vai trò: còn {left}.'],
  // Địa điểm, loại hình và tiện ích
  LOCATION_NOT_FOUND: [404, 'Không tìm thấy địa điểm'],
  LOCATION_INVALID_ID: [400, 'Mã địa điểm không hợp lệ'],
  LOCATION_PRICE_RANGE: [400, 'Giá tối thiểu không được lớn hơn giá tối đa'],
  LOCATION_AREA_RANGE: [
    400,
    'Diện tích tối thiểu không được lớn hơn diện tích tối đa',
  ],
  LOCATION_COORDINATES_INCOMPLETE: [
    400,
    'Vui lòng cung cấp đủ vĩ độ và kinh độ',
  ],
  LOCATION_RADIUS_NEEDS_POSITION: [400, 'Cần có vị trí để tìm theo bán kính'],
  LOCATION_ADDRESS_INCOMPLETE: [
    400,
    'Vui lòng nhập đủ tỉnh/thành, quận/huyện và quốc gia khi đổi địa chỉ',
  ],
  LOCATION_LOCK_REASON_REQUIRED: [400, 'Vui lòng nhập lý do khóa địa điểm'],
  LOCATION_NOT_YOURS: [403, 'Địa điểm này không phải của bạn'],
  LOCATION_EDIT_FORBIDDEN: [403, 'Bạn không có quyền chỉnh sửa địa điểm này'],
  LOCATION_LOCKED_BY_ADMIN: [
    403,
    'Địa điểm đang bị Admin khóa, không thể bật hoạt động',
  ],
  LOCATION_ROOMS_BELOW_BOOKED: [
    409,
    'Không thể giảm số phòng xuống dưới {minimum} vì đang có {minimum} phòng được đặt cùng lúc',
  ],
  LOCATION_TYPE_NOT_FOUND: [404, 'Không tìm thấy loại hình địa điểm'],
  LOCATION_TYPE_UNKNOWN: [400, 'Loại hình địa điểm không tồn tại'],
  LOCATION_TYPE_INACTIVE: [400, 'Loại hình địa điểm này đã ngừng sử dụng'],
  LOCATION_TYPE_CODE_TAKEN: [409, 'Mã loại hình địa điểm đã tồn tại'],
  LOCATION_TYPE_IN_USE: [
    409,
    'Không thể xóa loại hình đang được sử dụng bởi địa điểm',
  ],
  SERVICE_NOT_FOUND: [404, 'Không tìm thấy tiện ích'],
  SERVICE_UNKNOWN: [400, 'Một hoặc nhiều tiện ích không tồn tại'],
  SERVICE_INACTIVE: [400, 'Một hoặc nhiều tiện ích đã ngừng sử dụng'],
  SERVICE_NOTHING_TO_UPDATE: [400, 'Không có thông tin nào để cập nhật'],
  SERVICE_NAME_TAKEN: [409, 'Tên tiện ích đã tồn tại'],
  SERVICE_IN_USE: [
    409,
    'Tiện ích đang được địa điểm sử dụng, không thể xóa. Bạn có thể tắt tiện ích này.',
  ],
  UNLOCK_NOT_FOUND: [404, 'Không tìm thấy yêu cầu mở khóa'],
  UNLOCK_LOCATION_NOT_LOCKED: [409, 'Địa điểm này không bị khóa'],
  UNLOCK_ACCOUNT_NOT_LOCKED: [409, 'Tài khoản này không bị khóa'],
  UNLOCK_ALREADY_REQUESTED: [
    409,
    'Bạn đã gửi yêu cầu mở khóa. Vui lòng đợi Quản trị viên xử lý.',
  ],
  UNLOCK_ALREADY_DECIDED: [409, 'Yêu cầu này đã được xử lý'],
  // Đặt phòng
  BOOKING_NOT_FOUND: [404, 'Không tìm thấy đơn đặt phòng'],
  BOOKING_VIEW_FORBIDDEN: [403, 'Bạn không có quyền xem đơn đặt phòng này'],
  BOOKING_OWN_LOCATION: [403, 'Không thể đặt địa điểm của chính mình'],
  BOOKING_TOO_MANY_HOLDS: [
    409,
    'Bạn đang có {max} đơn chờ thanh toán. Vui lòng thanh toán hoặc hủy bớt trước khi đặt thêm.',
  ],
  BOOKING_SOLD_OUT: [400, 'Phòng đã hết trong khoảng thời gian này.'],
  BOOKING_TOTAL_INVALID: [400, 'Tổng tiền đặt phòng không hợp lệ'],
  BOOKING_START_TIME_PAST: [
    400,
    'Thời gian bắt đầu không được nằm trong quá khứ',
  ],
  BOOKING_START_DATE_PAST: [400, 'Ngày bắt đầu không được nằm trong quá khứ'],
  BOOKING_HOURLY_UNSUPPORTED: [
    400,
    'Địa điểm không hỗ trợ hình thức thuê theo giờ',
  ],
  BOOKING_NIGHTLY_UNSUPPORTED: [
    400,
    'Địa điểm không hỗ trợ hình thức thuê theo đêm',
  ],
  BOOKING_MIN_HOURS: [
    400,
    'Thời lượng thuê theo giờ tối thiểu là {minHours} giờ',
  ],
  BOOKING_HOURS_REQUIRED: [400, 'Vui lòng chọn đủ giờ bắt đầu và giờ kết thúc'],
  BOOKING_HOURS_ORDER: [400, 'Giờ kết thúc phải sau giờ bắt đầu'],
  BOOKING_HOURS_INVALID: [
    400,
    'Khoảng thời gian đặt phòng theo giờ không hợp lệ',
  ],
  BOOKING_DATES_REQUIRED: [
    400,
    'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc',
  ],
  BOOKING_DATES_ORDER: [400, 'Ngày kết thúc phải sau ngày bắt đầu'],
  BOOKING_DATES_INVALID: [400, 'Khoảng thời gian đặt phòng không hợp lệ'],
  BOOKING_STAY_TOO_LONG: [400, 'Mỗi lần chỉ đặt được tối đa {max} ngày'],
  BOOKING_HOURLY_PRICE_INVALID: [400, 'Giá theo giờ của địa điểm không hợp lệ'],
  BOOKING_NIGHTLY_PRICE_INVALID: [
    400,
    'Giá theo đêm của địa điểm không hợp lệ',
  ],
  BOOKING_NOT_CANCELLABLE: [400, 'Đặt phòng không ở trạng thái có thể hủy'],
  BOOKING_CLOSED: [
    409,
    'Đơn đã hoàn tất, đã hủy hoặc đã chốt nên không hủy được',
  ],
  BOOKING_NOT_UPCOMING: [409, 'Đơn không còn là đơn sắp tới'],
  BOOKING_PAST_CHECKOUT: [409, 'Đơn đã qua giờ trả phòng nên không hủy được'],
  BOOKING_NOT_AWAITING_PAYMENT: [
    400,
    'Đơn đặt phòng không ở trạng thái có thể thanh toán',
  ],
  BOOKING_HOLD_LOST: [400, 'Đơn đặt phòng không còn giữ chỗ'],
  BOOKING_HOLD_EXPIRED: [400, 'Đơn đặt phòng đã hết thời gian giữ chỗ 10 phút'],
  BOOKING_NO_SHOW_WINDOW: [
    409,
    'Chỉ báo được khách không đến trong 24 giờ sau giờ trả phòng, khi khách chưa nhận phòng',
  ],
  BOOKING_NO_SHOW_ANSWERED: [409, 'Đơn này không còn chờ bạn phản hồi'],
  BOOKING_NO_SHOW_ANSWERED_CONTACT: [
    409,
    'Đơn này không còn chờ bạn phản hồi. Vui lòng liên hệ hỗ trợ qua Zalo: {zalo}',
  ],
  BOOKING_NO_DISPUTE: [409, 'Đơn này không có tranh chấp cần kết luận'],
  // Nhận và trả phòng. {at} là thời điểm trong ngoặc, hoặc trống khi không rõ
  CHECKIN_CODE_REQUIRED: [
    400,
    'Vui lòng cung cấp mã QR hoặc mã đặt phòng để nhận phòng',
  ],
  CHECKIN_QR_INVALID: [400, 'Mã QR không hợp lệ hoặc đã bị giả mạo'],
  CHECKIN_QR_CODE_MISMATCH: [400, 'Mã QR không khớp với mã đặt phòng'],
  CHECKIN_QR_BOOKING_MISMATCH: [400, 'Mã QR không khớp với đơn đặt phòng'],
  CHECKIN_TICKET_UNAVAILABLE: [
    400,
    'Vé QR chỉ khả dụng cho đơn đã xác nhận thanh toán hoặc đang lưu trú',
  ],
  CHECKIN_FORBIDDEN: [403, 'Bạn không có quyền check-in cho cơ sở này'],
  CHECKIN_NOT_CONFIRMED: [
    400,
    'Chỉ có thể check-in cho đơn đã xác nhận thanh toán',
  ],
  CHECKIN_TOO_EARLY: [
    400,
    'Chưa đến ngày nhận phòng. Đơn này được nhận phòng {window}',
  ],
  CHECKIN_TOO_LATE: [
    400,
    'Đã hết thời gian nhận phòng. Đơn này được nhận phòng {window}',
  ],
  CHECKIN_ALREADY_DONE: [409, 'Đơn đặt phòng đã được check-in trước đó{at}'],
  CHECKIN_ALREADY_COMPLETED: [409, 'Đơn đặt phòng đã hoàn tất trước đó{at}'],
  CHECKIN_ALREADY_CANCELLED: [409, 'Đơn đặt phòng đã bị hủy{at}'],
  CHECKIN_ALREADY_NO_SHOW: [
    409,
    'Đơn đặt phòng đã ghi nhận khách không đến{at}',
  ],
  CHECKOUT_CODE_REQUIRED: [
    400,
    'Vui lòng cung cấp mã đặt phòng hoặc ID đơn đặt phòng',
  ],
  CHECKOUT_FORBIDDEN: [
    403,
    'Bạn không có quyền xác nhận trả phòng cho cơ sở này',
  ],
  CHECKOUT_NOT_CHECKED_IN: [
    400,
    'Chỉ có thể xác nhận trả phòng cho đơn đã check-in',
  ],
  // Thanh toán
  PAYMENT_NOT_FOUND: [404, 'Không tìm thấy giao dịch thanh toán'],
  PAYMENT_STREAM_FORBIDDEN: [403, 'Bạn không có quyền theo dõi giao dịch này'],
  PAYMENT_DEPOSIT_INVALID: [400, 'Số tiền đặt cọc không hợp lệ'],
  PAYMENT_LINK_CREATING: [
    409,
    'Liên kết thanh toán đang được tạo. Vui lòng thử lại.',
  ],
  PAYMENT_LINK_CLOSING: [
    409,
    'Liên kết thanh toán cũ đang được đóng. Vui lòng thử lại.',
  ],
  PAYMENT_LINK_NOT_CLOSED: [
    502,
    'Đơn đã hủy. Hệ thống sẽ thử đóng lại liên kết thanh toán.',
  ],
  PAYMENT_WEBHOOK_FAILED: [400, 'Không thể xử lý webhook thanh toán'],
  PAYMENT_UPDATE_FAILED: [500, 'Không thể cập nhật trạng thái thanh toán'],
  PAYMENT_GATEWAY_REJECTED: [
    400,
    'Cổng thanh toán từ chối yêu cầu. Vui lòng thử lại.',
  ],
  PAYMENT_GATEWAY_UNAUTHORIZED: [
    401,
    'Cổng thanh toán chưa sẵn sàng. Vui lòng liên hệ hỗ trợ.',
  ],
  PAYMENT_GATEWAY_FORBIDDEN: [
    403,
    'Cổng thanh toán không cho phép giao dịch này',
  ],
  PAYMENT_GATEWAY_NOT_FOUND: [
    404,
    'Không tìm thấy giao dịch trên cổng thanh toán',
  ],
  PAYMENT_GATEWAY_BUSY: [
    429,
    'Cổng thanh toán đang quá tải. Vui lòng thử lại sau.',
  ],
  PAYMENT_GATEWAY_FAILED: [
    500,
    'Cổng thanh toán gặp sự cố. Vui lòng thử lại sau.',
  ],
  PAYMENT_GATEWAY_UNREACHABLE: [
    502,
    'Không thể kết nối với cổng thanh toán PayOS',
  ],
  // Hoàn tiền
  REFUND_NOT_FOUND: [404, 'Không tìm thấy yêu cầu hoàn tiền'],
  REFUND_DEPOSIT_NOT_FOUND: [400, 'Không tìm thấy khoản cọc đã thanh toán'],
  REFUND_CREATE_FAILED: [500, 'Lỗi khi tạo yêu cầu hoàn tiền'],
  REFUND_BANK_INFO_REQUIRED: [
    400,
    'Vui lòng cung cấp đủ ngân hàng, số tài khoản và tên chủ tài khoản để nhận tiền hoàn',
  ],
  REFUND_ACCOUNT_FORMAT: [
    400,
    'Số tài khoản phải gồm 6 đến 19 chữ số hoặc chữ cái',
  ],
  REFUND_ACCOUNT_UPDATE_NOT_NEEDED: [
    409,
    'Yêu cầu hoàn tiền này không cần cập nhật tài khoản',
  ],
  REFUND_REFERENCE_REQUIRED: [400, 'Vui lòng nhập mã giao dịch'],
  REFUND_REJECT_REASON_REQUIRED: [400, 'Vui lòng nhập lý do từ chối hoàn tiền'],
  REFUND_NOT_CLAIMED: [
    409,
    'Hãy nhận chuyển tay yêu cầu này trước khi ghi nhận đã chuyển',
  ],
  REFUND_CANNOT_REJECT: [
    409,
    'Đơn do quản trị viên hủy hoặc tiền đến sau khi đơn đã đóng nên khách luôn được hoàn cọc',
  ],
  REFUND_NO_BANK_ACCOUNT: [409, 'Khách chưa khai báo tài khoản nhận tiền'],
  REFUND_STATE_CONFLICT: [
    409,
    'Trạng thái hiện tại của yêu cầu hoàn tiền không cho phép thao tác này',
  ],
  REFUND_CLAIMED_BY_OTHER: [
    403,
    'Yêu cầu này đang được quản trị viên khác chuyển tay',
  ],
  // Chuyển tiền tự động
  TRANSFER_NOT_FOUND: [404, 'Không tìm thấy lệnh chuyển tiền'],
  TRANSFER_REFUND_NOT_APPROVABLE: [
    409,
    'Yêu cầu này không ở trạng thái chờ duyệt hoặc chuyển tiền lỗi',
  ],
  TRANSFER_PAYOUT_NOT_APPROVABLE: [
    409,
    'Khoản này không ở trạng thái chờ chi hoặc chuyển tiền lỗi',
  ],
  TRANSFER_ACCOUNT_INVALID: [400, 'Số tài khoản không hợp lệ'],
  TRANSFER_BANK_UNSUPPORTED: [400, 'Ngân hàng này không nhận chuyển khoản'],
  TRANSFER_BANK_FIXED: [
    400,
    'Ngân hàng đã xác định, không thể chọn ngân hàng khác',
  ],
  TRANSFER_BANK_REQUIRED: [400, 'Vui lòng chọn ngân hàng nhận tiền'],
  TRANSFER_LIST_CHANGED: [
    409,
    'Danh sách đã thay đổi. Vui lòng xem lại trước khi duyệt.',
  ],
  TRANSFER_TARGET_CHANGED: [
    409,
    'Số tiền hoặc tài khoản nhận đã thay đổi. Vui lòng xem lại trước khi duyệt.',
  ],
  TRANSFER_BALANCE_SHORT: [
    409,
    'Số dư kênh chi không đủ, còn thiếu {missing} VND. Chưa khoản nào được duyệt.',
  ],
  TRANSFER_ALREADY_EXISTS: [409, 'Khoản này đã có lệnh chuyển tiền'],
  TRANSFER_NOT_RESOLVABLE: [
    409,
    'Chỉ kết luận được lệnh chưa rõ kết quả và đã được cảnh báo',
  ],
  TRANSFER_OTHER_CHANNEL: [
    409,
    'Lệnh này thuộc kênh chi khác. Hãy khôi phục khóa cũ để kiểm tra.',
  ],
  TRANSFER_RESOLUTION_CONTRADICTS: [
    409,
    'Kết luận trái với trạng thái trên payOS. Vui lòng kiểm tra lại.',
  ],
  TRANSFER_RESOLUTION_TOO_EARLY: [
    409,
    'Chưa đủ căn cứ là tiền chưa được chuyển. Hãy đợi đủ 24 giờ từ lần gửi cuối hoặc liên hệ payOS.',
  ],
  TRANSFER_CHANGED: [409, 'Lệnh vừa thay đổi. Vui lòng tải lại.'],
  TRANSFER_ALREADY_SENT: [409, 'Lệnh đã được gửi, không thể hủy'],
  TRANSFER_PREVIOUS_ALIVE: [
    409,
    'Lệnh cũ {referenceId} có thể vẫn còn hiệu lực. Hãy kiểm tra trên payOS trước khi chuyển lại.',
  ],
  TRANSFER_REFERENCE_USED: [
    409,
    'Mã giao dịch này đã được dùng cho một khoản khác',
  ],
  TRANSFER_BALANCE_UNAVAILABLE: [
    503,
    'Không đọc được số dư kênh chi. Chưa khoản nào được duyệt.',
  ],
  TRANSFER_CHANNEL_NOT_CONFIGURED: [503, 'Kênh chi chưa được cấu hình'],
  TRANSFER_GATEWAY_UNREACHABLE: [
    503,
    'Không tra được payOS. Vui lòng thử lại sau.',
  ],
  // Chi trả cho Chủ cơ sở
  PAYOUT_NOT_FOUND: [404, 'Không tìm thấy khoản chi trả'],
  PAYOUT_PASSWORD_WRONG: [403, 'Mật khẩu hiện tại không đúng'],
  PAYOUT_ACCOUNT_CHANGED: [
    409,
    'Tài khoản vừa được khai báo ở nơi khác. Vui lòng tải lại trang.',
  ],
  PAYOUT_STATUS_INVALID: [400, 'Trạng thái không hợp lệ'],
  PAYOUT_NO_BANK_ACCOUNT: [409, 'Chủ cơ sở chưa khai báo tài khoản'],
  PAYOUT_ALREADY_PAID: [409, 'Khoản này đã được chuyển'],
  PAYOUT_CLAIMED_BY_OTHER: [
    409,
    'Khoản này đang được quản trị viên khác xử lý',
  ],
  PAYOUT_NOT_YOURS: [403, 'Khoản này đang được quản trị viên khác xử lý'],
  PAYOUT_NOT_IN_PROGRESS: [409, 'Khoản này không ở trạng thái đang chuyển'],
  PAYOUT_AUTOMATIC: [409, 'Khoản này đang được hoặc đã được chuyển tự động'],
  PAYOUT_CLAIM_OUTDATED: [
    409,
    'Màn hình đã cũ: khoản này đã được bắt đầu lại. Vui lòng tải lại.',
  ],
  // Đánh giá và hỏi đáp
  REVIEW_NOT_FOUND: [404, 'Không tìm thấy đánh giá'],
  REVIEW_REPORT_NOT_FOUND: [404, 'Không tìm thấy báo cáo đánh giá'],
  REVIEW_BOOKING_NOT_COMPLETED: [
    400,
    'Chỉ được đánh giá khi đơn đặt phòng đã hoàn thành',
  ],
  REVIEW_BOOKING_NOT_YOURS: [
    403,
    'Bạn không có quyền đánh giá đơn đặt phòng này',
  ],
  REVIEW_OWN_LOCATION: [
    403,
    'Chủ cơ sở không được tự đánh giá địa điểm của mình',
  ],
  REVIEW_REPLY_FORBIDDEN: [
    403,
    'Bạn không có quyền phản hồi đánh giá của địa điểm này',
  ],
  REVIEW_ALREADY_EXISTS: [409, 'Đơn đặt phòng này đã được đánh giá'],
  REVIEW_ALREADY_REPORTED: [409, 'Bạn đã báo cáo đánh giá này trước đó'],
  QUESTION_NOT_FOUND: [404, 'Không tìm thấy câu hỏi'],
  QUESTION_CONTAINS_CONTACT: [
    400,
    'Nội dung không được chứa {found}. Vui lòng bỏ {found} rồi gửi lại.',
  ],
  QUESTION_OWN_LOCATION: [
    403,
    'Bạn không thể đặt câu hỏi cho địa điểm của mình',
  ],
  QUESTION_ANSWER_FORBIDDEN: [
    403,
    'Bạn không có quyền trả lời câu hỏi của địa điểm này',
  ],
  QUESTION_TOO_MANY_WAITING: [
    409,
    'Bạn đang có {max} câu hỏi chờ trả lời ở địa điểm này. Vui lòng đợi chủ cơ sở trả lời.',
  ],
  QUESTION_HIDDEN: [409, 'Câu hỏi đã bị Quản trị viên ẩn'],
  // Thông báo
  NOTIFICATION_NOT_FOUND: [404, 'Không tìm thấy thông báo'],
  NOTIFICATION_NOT_YOURS: [403, 'Bạn không có quyền cập nhật thông báo này'],
  NOTIFICATION_STREAM_FORBIDDEN: [
    403,
    'Bạn không có quyền nhận các thông báo này',
  ],
  NOTIFICATION_COUNT_FLAG_INVALID: [
    400,
    'Tham số includeUnreadCount phải là true hoặc false',
  ],
  NOTIFICATION_PAGE_INVALID: [400, 'Số trang không hợp lệ'],
  NOTIFICATION_AUDIENCE_INVALID: [
    400,
    'Tham số audience phải là client hoặc cms',
  ],
  NOTIFICATION_PUSH_MOBILE_ONLY: [
    400,
    'Chỉ đăng ký nhận thông báo đẩy được trên ứng dụng di động',
  ],
  NOTIFICATION_PUSH_CLIENT_ONLY: [
    403,
    'Tài khoản này không đăng ký nhận thông báo đẩy được',
  ],
  // Tải tệp
  UPLOAD_TOO_LARGE: [413, 'Tệp hoặc nội dung gửi lên quá lớn'],
  UPLOAD_TYPE_NOT_ALLOWED: [400, 'Chỉ nhận tệp định dạng: {types}'],
  UPLOAD_LOCATION_IMAGE_ONLY: [400, 'Địa điểm chỉ hỗ trợ tải ảnh lên'],
  UPLOAD_IMAGE_REQUIRED: [400, 'Vui lòng chọn ảnh'],
  UPLOAD_IMAGE_TYPE: [400, 'Tệp không được hỗ trợ. Vui lòng chọn tệp ảnh.'],
  UPLOAD_IMAGE_TOO_LARGE: [400, 'Ảnh vượt quá dung lượng tối đa 10MB'],
  UPLOAD_VIDEO_REQUIRED: [400, 'Vui lòng chọn video'],
  UPLOAD_VIDEO_TYPE: [400, 'Tệp không được hỗ trợ. Vui lòng chọn tệp video.'],
  UPLOAD_VIDEO_TOO_LARGE: [400, 'Video vượt quá dung lượng tối đa 50MB'],
  UPLOAD_FAILED: [500, 'Không thể tải tệp lên. Vui lòng thử lại.'],
  UPLOAD_DELETE_FAILED: [500, 'Không thể xóa tệp. Vui lòng thử lại.'],
  // Báo cáo
  REPORT_DATES_REQUIRED: [400, 'Vui lòng chọn cả ngày bắt đầu và kết thúc'],
  REPORT_DATE_INVALID: [400, 'Ngày không hợp lệ'],
  REPORT_DATES_ORDER: [400, 'Ngày kết thúc phải từ ngày bắt đầu trở đi'],
  REPORT_PERIOD_TOO_LONG: [400, 'Kỳ báo cáo tối đa {max} ngày'],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCode = keyof typeof ERRORS;
