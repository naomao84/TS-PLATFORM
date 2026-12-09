import sys
import os
import time
import json
import pyautogui
import pygetwindow as gw
from PIL import Image
import cv2
import numpy as np

def run_capture():
    try:
        # 1. 윈도우 찾기
        windows = gw.getWindowsWithTitle('Adobe Acrobat Pro 2020')
        if not windows:
            # Try just Adobe Acrobat
            windows = gw.getWindowsWithTitle('Adobe Acrobat')
        
        if not windows:
            print(json.dumps({"status": "error", "message": "Adobe Acrobat Pro 2020 창을 찾을 수 없습니다."}))
            sys.exit(1)

        win = windows[0]
        
        # 최소화 상태면 복구
        if win.isMinimized:
            win.restore()
        
        win.activate()
        time.sleep(1) # 창 활성화 대기

        # 2. 뷰어 초기 설정 (단일 페이지 보기 - Ctrl+0)
        # pyautogui.hotkey('ctrl', '0')
        # time.sleep(0.5)

        # 캡처를 저장할 임시 폴더
        temp_dir = os.path.join(os.getcwd(), 'capture_temp')
        if not os.path.exists(temp_dir):
            os.makedirs(temp_dir)

        # 기존 캡처 파일 삭제
        for f in os.listdir(temp_dir):
            if f.endswith('.png'):
                os.remove(os.path.join(temp_dir, f))

        image_paths = []
        prev_image = None
        page_idx = 0
        max_pages = 500 # 무한 루프 방지
        
        while page_idx < max_pages:
            # 3. 캡처 수행
            # 창의 좌표 및 크기 가져오기
            left, top, width, height = win.left, win.top, win.width, win.height
            
            # 너무 작으면 무시
            if width <= 0 or height <= 0:
                break
                
            screenshot = pyautogui.screenshot(region=(left, top, width, height))
            current_image = np.array(screenshot)
            current_image_gray = cv2.cvtColor(current_image, cv2.COLOR_BGR2GRAY)

            # 4. 이전 페이지와 비교 (마지막 페이지 체크)
            if prev_image is not None:
                # 크기가 같을 경우에만 비교
                if current_image_gray.shape == prev_image.shape:
                    # 차이 계산
                    diff = cv2.absdiff(current_image_gray, prev_image)
                    non_zero = np.count_nonzero(diff)
                    total_pixels = diff.shape[0] * diff.shape[1]
                    difference_ratio = non_zero / total_pixels
                    
                    # 차이가 거의 없으면 (0.1% 미만) 마지막 페이지로 간주
                    if difference_ratio < 0.001:
                        break
            
            prev_image = current_image_gray

            # 5. 이미지 저장
            img_path = os.path.join(temp_dir, f'page_{page_idx}.png')
            screenshot.save(img_path)
            image_paths.append(img_path)

            # 6. 다음 페이지로 이동 (Page Down)
            pyautogui.press('pagedown')
            time.sleep(0.5) # 페이지 넘어가는 시간 대기
            
            page_idx += 1

        print(json.dumps({"status": "success", "data": image_paths}))

    except Exception as e:
        print(json.dumps({"status": "error", "message": str(e)}))

if __name__ == "__main__":
    run_capture()
