/**
 * ChatInput Component Tests
 * 
 * TDD: Message input with send button
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { ChatInput } from '../ChatInput';

describe('ChatInput', () => {
  describe('rendering', () => {
    it('should render input field', () => {
      render(<ChatInput onSend={() => {}} />);
      expect(screen.getByPlaceholderText(/type.*message/i)).toBeInTheDocument();
    });
    
    it('should render send button', () => {
      render(<ChatInput onSend={() => {}} />);
      expect(screen.getByLabelText(/send message/i)).toBeInTheDocument();
    });
    
    it('should have custom placeholder', () => {
      render(<ChatInput onSend={() => {}} placeholder="Say something..." />);
      expect(screen.getByPlaceholderText('Say something...')).toBeInTheDocument();
    });
  });
  
  describe('input behavior', () => {
    it('should allow typing', () => {
      render(<ChatInput onSend={() => {}} />);
      const input = screen.getByPlaceholderText(/type.*message/i) as HTMLInputElement;
      
      fireEvent.change(input, { target: { value: 'Hello' } });
      expect(input.value).toBe('Hello');
    });
    
    it('should clear input after sending', async () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i) as HTMLInputElement;
      
      fireEvent.change(input, { target: { value: 'Hello' } });
      fireEvent.click(screen.getByLabelText(/send message/i));
      
      await waitFor(() => {
        expect(input.value).toBe('');
      });
    });
    
    it('should not send empty messages', () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      
      fireEvent.click(screen.getByLabelText(/send message/i));
      
      expect(handleSend).not.toHaveBeenCalled();
    });
    
    it('should not send whitespace-only messages', () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      
      fireEvent.change(input, { target: { value: '   ' } });
      fireEvent.click(screen.getByLabelText(/send message/i));
      
      expect(handleSend).not.toHaveBeenCalled();
    });
  });
  
  describe('send action', () => {
    it('should call onSend with message', async () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      
      fireEvent.change(input, { target: { value: 'Hello world' } });
      fireEvent.click(screen.getByLabelText(/send message/i));
      
      await waitFor(() => {
        expect(handleSend).toHaveBeenCalledWith('Hello world');
      });
    });
    
    it('should trim message before sending', async () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      
      fireEvent.change(input, { target: { value: '  Hello  ' } });
      fireEvent.click(screen.getByLabelText(/send message/i));
      
      await waitFor(() => {
        expect(handleSend).toHaveBeenCalledWith('Hello');
      });
    });
    
    it('should send on Enter key', async () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      
      fireEvent.change(input, { target: { value: 'Hello' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      
      await waitFor(() => {
        expect(handleSend).toHaveBeenCalledWith('Hello');
      });
    });
    
    it('should not send on Shift+Enter', () => {
      const handleSend = vi.fn();
      render(<ChatInput onSend={handleSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      
      fireEvent.change(input, { target: { value: 'Hello' } });
      fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
      
      expect(handleSend).not.toHaveBeenCalled();
    });
  });
  
  describe('disabled state', () => {
    it('should disable input when disabled', () => {
      render(<ChatInput onSend={() => {}} disabled />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      expect(input).toBeDisabled();
    });
    
    it('should disable send button when disabled', () => {
      render(<ChatInput onSend={() => {}} disabled />);
      const button = screen.getByLabelText(/send message/i);
      expect(button).toBeDisabled();
    });
  });
  
  describe('loading state', () => {
    it('should show loading state', () => {
      render(<ChatInput onSend={() => {}} isLoading />);
      const chatInput = screen.getByTestId('chat-input');
      expect(chatInput).toBeInTheDocument();
      const input = screen.getByPlaceholderText(/type.*message/i);
      expect(input).toBeDisabled();
      const sendBtn = screen.getByTestId('btn-send-message');
      expect(sendBtn).toBeDisabled();
    });
    
    it('should disable input when loading', () => {
      render(<ChatInput onSend={() => {}} isLoading />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      expect(input).toBeDisabled();
    });
  });
  
  describe('max length', () => {
    it('should enforce max length', () => {
      render(<ChatInput onSend={() => {}} maxLength={10} />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      // Component passes maxLength to input; jsdom does not enforce truncation on programmatic value
      expect(input).toHaveAttribute('maxlength', '10');
    });
  });
  
  describe('a message that does not go through', () => {
    it('comes back into the box with the reason shown', async () => {
      const onSend = vi.fn().mockRejectedValue(new Error('Your sign-in expired. Enter your name again to take part.'));
      render(<ChatInput onSend={onSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);

      fireEvent.change(input, { target: { value: 'Great save!' } });
      fireEvent.click(screen.getByLabelText(/send message/i));

      await waitFor(() => {
        expect(screen.getByTestId('error-chat-send')).toHaveTextContent(
          'Your sign-in expired. Enter your name again to take part.',
        );
      });
      expect(input).toHaveValue('Great save!');
    });

    it('clears the reason once the viewer types again', async () => {
      const onSend = vi.fn().mockRejectedValue(new Error('Chat is turned off for this game.'));
      render(<ChatInput onSend={onSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);

      fireEvent.change(input, { target: { value: 'Hello' } });
      fireEvent.click(screen.getByLabelText(/send message/i));
      await waitFor(() => expect(screen.getByTestId('error-chat-send')).toBeInTheDocument());

      fireEvent.change(input, { target: { value: 'Hello again' } });
      expect(screen.queryByTestId('error-chat-send')).not.toBeInTheDocument();
    });

    it('shows nothing when the message is sent', async () => {
      const onSend = vi.fn().mockResolvedValue(undefined);
      render(<ChatInput onSend={onSend} />);
      const input = screen.getByPlaceholderText(/type.*message/i);

      fireEvent.change(input, { target: { value: 'Hello' } });
      fireEvent.click(screen.getByLabelText(/send message/i));

      await waitFor(() => expect(onSend).toHaveBeenCalledWith('Hello'));
      expect(input).toHaveValue('');
      expect(screen.queryByTestId('error-chat-send')).not.toBeInTheDocument();
    });
  });

  describe('a message refused because the sign-in ran out', () => {
    // The chat leaves the screen while the page signs the viewer in again, so the page
    // keeps the text and hands it back to the new message field.
    it('comes back in the field, with the reason, when the chat is back', () => {
      const shown = vi.fn();
      render(<ChatInput onSend={() => {}} unsentMessage="Great save!" onUnsentMessageShown={shown} />);

      expect(screen.getByTestId('input-chat-message')).toHaveValue('Great save!');
      expect(screen.getByTestId('error-chat-send')).toHaveTextContent(
        'You were signed out, so this message was not sent. Send it again.',
      );
      expect(shown).toHaveBeenCalledTimes(1);
    });

    it('is sent like any other message, and the reason goes away', async () => {
      const onSend = vi.fn().mockResolvedValue(undefined);
      render(<ChatInput onSend={onSend} unsentMessage="Great save!" />);

      fireEvent.click(screen.getByLabelText(/send message/i));

      await waitFor(() => expect(onSend).toHaveBeenCalledWith('Great save!'));
      expect(screen.getByTestId('input-chat-message')).toHaveValue('');
      expect(screen.queryByTestId('error-chat-send')).not.toBeInTheDocument();
    });

    it('starts empty, with no note, when there is nothing to give back', () => {
      render(<ChatInput onSend={() => {}} unsentMessage={null} />);

      expect(screen.getByTestId('input-chat-message')).toHaveValue('');
      expect(screen.queryByTestId('error-chat-send')).not.toBeInTheDocument();
    });
  });

  describe('accessibility', () => {
    it('should have proper ARIA label on input', () => {
      render(<ChatInput onSend={() => {}} />);
      expect(screen.getByLabelText(/message input/i)).toBeInTheDocument();
    });
    
    it('should focus input on mount', async () => {
      render(<ChatInput onSend={() => {}} autoFocus />);
      const input = screen.getByPlaceholderText(/type.*message/i);
      
      await waitFor(() => {
        expect(input).toHaveFocus();
      });
    });
  });
});

