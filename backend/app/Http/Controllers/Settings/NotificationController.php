<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;

use App\Http\Requests\Notification\NotificationListRequest;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function __construct(
        protected NotificationService $notificationService
    ) {}

    /**
     * Get notifications for authenticated web user.
     * GET /api/notifications
     */
    public function index(NotificationListRequest $request): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $perPage = $request->filled('per_page') ? (int) $request->input('per_page') : null;
        $page    = max(1, (int) $request->input('page', 1));
        $limit   = $perPage ?? (int) $request->input('limit', 50);
        $offset  = $request->filled('offset')
            ? (int) $request->input('offset')
            : ($perPage !== null ? ($page - 1) * $perPage : 0);

        $notifications = $this->notificationService->getNotificationsForUser($user, $limit, $offset);
        $unreadCount   = $this->notificationService->getUnreadCountForUser($user);
        $totalCount    = $this->notificationService->getTotalCountForUser($user);

        return response()->json([
            'notifications' => $notifications,
            'unread_count'  => $unreadCount,
            'total'         => $totalCount,
            'has_more'      => ($offset + $notifications->count()) < $totalCount,
        ]);
    }

    /**
     * Get unread notifications badge count.
     * GET /api/notifications/unread-count
     */
    public function unreadCount(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['unread_count' => 0]);
        }

        return response()->json([
            'unread_count' => $this->notificationService->getUnreadCountForUser($user),
        ]);
    }

    /**
     * Mark a single notification as read.
     * POST /api/notifications/{id}/read
     */
    public function markAsRead(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $this->notificationService->markNotificationAsReadForUser((int) $id, $user);

        return response()->json([
            'success' => true,
            'message' => 'Notification marked as read.',
        ]);
    }

    /**
     * Mark all notifications as read for current user.
     * POST /api/notifications/read-all
     */
    public function markAllAsRead(Request $request): JsonResponse
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        $this->notificationService->markAllAsReadForUser($user);

        return response()->json([
            'success' => true,
            'message' => 'All notifications marked as read.',
        ]);
    }
}
